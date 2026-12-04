using System;
using System.Collections.Generic;
using GlowUp.Common;
using GlowUp.Data;
using GlowUp.Scan;
using GlowUp.Views;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace GlowUp.AR
{
    /// <summary>
    /// AR Try-On scene: the front camera with a face guide, the shades of the chosen product, the
    /// shades recommended for the user's skin tone, the finish (matte, satin, glossy, shimmer,
    /// metallic), a strength slider, the before/after split and a product picker.
    /// Only the part of the face the product is made for can be chosen (a lipstick: Lips only).
    /// Opened from the dashboard / bottom bar it first asks which saved product to try; opened from
    /// a result or a recommendation it starts with that product.
    /// </summary>
    public class ArTryOnFlowController : MonoBehaviour
    {
        [Header("Camera and preview")]
        [SerializeField] private CameraFeedController cameraFeed;
        [SerializeField] private FallbackMakeupOverlay makeup;
        [Tooltip("Live face tracking. When it is set, it decides: tracking on phones that support it, the guided preview on the others.")]
        [SerializeField] private ArFaceTrackingController liveTracking;
        [SerializeField] private TextMeshProUGUI statusText;
        [SerializeField] private string msgAlign = "Line your face up with the guide";
        [SerializeField] private string msgStarting = "Starting the camera...";
        [Tooltip("The light card that fills the camera box until there is a camera picture: it says why the camera is asked for, that it is starting, or that it is off. Without it the box is an empty dark area meanwhile.")]
        [SerializeField] private CameraWaitCard cameraCard;

        [Header("Product")]
        [SerializeField] private TextMeshProUGUI productText;
        [Tooltip("{0} = product name, {1} = cosmetic type")]
        [SerializeField] private string productFormat = "Trying: {0} ({1})";
        [SerializeField] private string productNone = "Choose a product to try on";
        [SerializeField] private Button changeProductButton;

        [Header("Part and texture, chosen from the product (29 Nov 2026)")]
        [Tooltip("On = the part of the face and the texture follow from the product's details (no chips; the tabs below are hidden if the scene still has them). Off = the old Lips/Cheeks/... and Matte/Satin/... tabs can be tapped again.")]
        [SerializeField] private bool autoAreaAndFinish = true;
        [Tooltip("Said when the product puts no colour on the face (a primer, a setting spray)")]
        [SerializeField] private string msgNoColour = "This product adds no colour, so there is nothing to preview. Pick a lipstick, blush, eyeshadow or foundation.";
        [Header("Scan result to Try On (owner QA, 1 Dec 2026)")]
        [Tooltip("Said for a kind of make-up AR Try-On has no part of the face for")]
        [SerializeField] private string msgNotSupported = "AR Try-On can't show this kind of product yet. Pick a lipstick, blush, eyeshadow, brow or face product.";
        [Tooltip("Said when the product has no verified shades and no colour was read from its pack")]
        [SerializeField] private string msgNoShades = "This product has no verified shades yet, so there is nothing to try on. Pick another product.";
        [Tooltip("Said when a shade of the product is chosen. {0} = its code and name, e.g. \"12A Nude Thrill\"")]
        [SerializeField] private string msgShadeFormat = "Shade: {0}";
        [Tooltip("The recognised shade is picked only when the colour the camera read is at most this far (CIE Lab) from a listed shade")]
        [SerializeField] private float recogniseDistance = 12f;

        [Header("Where the colour goes (tabs in this order: Lips, Cheeks, Eyes, Face, Brows). Only used when Auto Area And Finish is off.")]
        [SerializeField] private ChoiceTabs areaTabs;
        [Tooltip("On = only the part the product is made for can be chosen (a lipstick: Lips only). Off = every part can be chosen.")]
        [SerializeField] private bool onlyMatchingArea = true;
        [Tooltip("Said in the guided preview when brows are chosen: brow colour needs live face tracking")]
        [SerializeField] private string msgBrowsNeedLive = "Brow colour needs live face tracking, which this phone does not offer. Pick a lip, cheek or eye product to try here.";

        [Header("Finish (tabs in the order of Finish Names). The tabs are only used when Auto Area And Finish is off.")]
        [SerializeField] private ChoiceTabs finishTabs;
        [Tooltip("The finish of each tab. The names must match the list 'Finishes' on FallbackMakeupOverlay.")]
        [SerializeField] private string[] finishNames = { "matte", "satin", "glossy", "shimmer", "metallic" };
        [Tooltip("One line: the part, the texture and where the texture came from, e.g. \"Lips · Glossy · from the product's details\". Built in the scene (FinishSourceText).")]
        [SerializeField] private TextMeshProUGUI finishSourceText;
        [Tooltip("The finish used when the scan did not tell the product's finish")]
        [SerializeField] private string defaultFinish = "satin";

        [Header("Before and after")]
        [SerializeField] private BeforeAfterSplit split;

        [Header("Shades")]
        [Tooltip("Hidden when the product has no shades of its own")]
        [SerializeField] private GameObject productShadesGroup;
        [SerializeField] private ShadeButton[] productShadeButtons;
        [SerializeField] private ShadeButton[] recommendedShadeButtons;
        [SerializeField] private TextMeshProUGUI recommendedLabel;
        [Tooltip("{0} = the user's skin tone")]
        [SerializeField] private string recommendedFormat = "Recommended for {0} skin";
        [SerializeField] private string recommendedNoTone = "Recommended shades";

        [Header("Two options: this product | recommended for you (owner QA #6, 1 Dec 2026)")]
        [Tooltip("0 = the chosen product's own shades, 1 = real products and shades recommended for the user's profile. A scene without it keeps the old row.")]
        [SerializeField] private ChoiceTabs sourceTabs;
        [Tooltip("The old row of suggested colours: hidden when the cards are there (those colours were not real products)")]
        [SerializeField] private GameObject recommendedShadesGroup;
        [SerializeField] private GameObject recommendedSection;
        [SerializeField] private RectTransform recommendedCardsContent;
        [Tooltip("The pattern card. Hidden when the app runs and copied once per recommendation.")]
        [SerializeField] private RecommendedShadeCard recommendedCardTemplate;
        [SerializeField] private TextMeshProUGUI recommendedSummaryText;
        [SerializeField] private int maxRecommendedCards = 10;
        [SerializeField] private string msgRecommendedLoading = "Finding shades for your profile...";
        [SerializeField] private string msgRecommendedNoProduct = "Choose a product first. Recommendations follow its kind.";
        [SerializeField] private string msgRecommendedNoKind = "No recommendations for this kind of product.";

        [Header("Strength")]
        [SerializeField] private Slider intensitySlider;
        [SerializeField] private TextMeshProUGUI intensityValueText;
        [SerializeField] private Button lessButton;
        [SerializeField] private Button moreButton;
        [Range(0f, 1f)] [SerializeField] private float startIntensity = 0.6f;
        [Tooltip("How much one tap on - or + changes the strength")]
        [Range(0.01f, 0.5f)] [SerializeField] private float intensityStep = 0.1f;

        [Header("Product picker")]
        [SerializeField] private OverlayPanel pickerPanel;
        [SerializeField] private RectTransform pickerContent;
        [Tooltip("The pattern tile. Hidden when the app runs and copied once per saved make-up product.")]
        [SerializeField] private ProductTileView pickerTileTemplate;
        [SerializeField] private TextMeshProUGUI pickerEmptyText;
        [Tooltip("Typing here narrows the saved products, and also finds make-up in the product inventory that was never scanned")]
        [SerializeField] private TMP_InputField pickerSearchInput;
        [Tooltip("Letters needed before the product inventory is searched")]
        [SerializeField] private int searchFromLetters = 2;
        [Tooltip("Most inventory products shown for one search")]
        [SerializeField] private int maximumSearchResults = 24;
        [SerializeField] private string msgNothingFound = "No make-up found for that search. Try another word, or scan the product.";
        [SerializeField] private Button pickerScanButton;
        [SerializeField] private CosmeticTypeIcons typeIcons;
        [SerializeField] private string msgNoMakeup = "You have no saved make-up yet. Scan a lipstick, blush, eyeshadow or foundation first, then come back to try it on.";

        [Header("Buttons / scenes")]
        [SerializeField] private Button backButton;
        [SerializeField] private string backScene = SceneNames.Dashboard;
        [SerializeField] private string scanScene = SceneNames.AiSmartAnalysis;

        ScanRecord record;
        UserProfileData profile;
        ShadeButton selected;
        readonly List<GameObject> pickerRows = new List<GameObject>();
        // 24 Nov 2026 (owner): several products at once. The look = the products picked from a list (the dashboard's drag, Recent Scans, "try on all"):
        // the one being edited is `record` (its shade, finish and part show in the controls); every other product of the look is worn on its own part of the face.
        readonly List<ScanRecord> look = new List<ScanRecord>();
        [SerializeField] private string lookFormat = "Trying {0} products: {1}";
        [SerializeField] private string lookPickHint = "Tap the products to wear together. A tick means it is on. Only one product can colour the same part of the face.";

        void Awake()
        {
            HideBottomBar();
            if (pickerTileTemplate != null) pickerTileTemplate.gameObject.SetActive(false);
            if (backButton != null) backButton.onClick.AddListener(() => { StopCamera(); SceneNavigator.Go(backScene); });
            if (changeProductButton != null) changeProductButton.onClick.AddListener(OpenPicker);
            if (pickerScanButton != null) pickerScanButton.onClick.AddListener(() => { StopCamera(); SceneNavigator.Go(scanScene); });
            // 29 Nov 2026: the part and the texture follow from the product. A scene built before then still has the tabs: they are hidden.
            if (autoAreaAndFinish)
            {
                if (areaTabs != null) areaTabs.gameObject.SetActive(false);
                if (finishTabs != null) finishTabs.gameObject.SetActive(false);
                areaTabs = null; finishTabs = null;
            }
            if (areaTabs != null) areaTabs.Changed += _ => OnAreaChanged();
            if (finishTabs != null) finishTabs.Changed += index =>
            {
                ApplyFinish(index);
                if (finishSourceText != null && finishNames != null && index >= 0 && index < finishNames.Length)
                    finishSourceText.text = ArTexturePreference.Line(CurrentArea(), finishNames[index], ArTexturePreference.Source.Chosen);
            };
            if (split != null) split.Changed += on => { if (liveTracking != null) liveTracking.SetCompare(on); };
            foreach (ShadeButton b in AllShadeButtons()) if (b != null) b.Clicked += Select;
            if (intensitySlider != null)
            {
                intensitySlider.minValue = 0f; intensitySlider.maxValue = 1f;
                intensitySlider.SetValueWithoutNotify(Mathf.Max(startIntensity, MakeupQuality.StartStrength));
                intensitySlider.onValueChanged.AddListener(_ => ApplyIntensity());
            }
            if (lessButton != null) lessButton.onClick.AddListener(() => { if (intensitySlider != null) intensitySlider.value = Mathf.Clamp01(intensitySlider.value - intensityStep); });
            if (moreButton != null) moreButton.onClick.AddListener(() => { if (intensitySlider != null) intensitySlider.value = Mathf.Clamp01(intensitySlider.value + intensityStep); });
            if (cameraFeed != null) cameraFeed.Started += OnCameraStarted;
            if (liveTracking != null) { liveTracking.ModeDecided += OnModeDecided; liveTracking.FollowsFaceChanged += RefreshAreaTabs; }
            if (cameraCard != null) cameraCard.ActionPressed += OnCameraCardAction;
            if (pickerSearchInput != null) pickerSearchInput.onValueChanged.AddListener(_ => FillPicker());
            if (recommendedCardTemplate != null) recommendedCardTemplate.gameObject.SetActive(false);
            if (sourceTabs != null)
            {
                if (recommendedShadesGroup != null) recommendedShadesGroup.SetActive(false);
                sourceTabs.Changed += index => { ApplySource(); if (index == 1) ScrollSwitchToTop(); };
                ApplySource();
            }
        }

        /// <summary>
        /// 2 Dec 2026 (owner): AR Try-On has no bottom bar (Recent | Start Scan | Try On); the Back button at the top left and Android
        /// Back leave the screen. The controls move down into the bar's place and the camera view grows by the same height, so no empty
        /// space is left. Only THIS screen's copy of the bar is switched off: every other screen has its own and keeps it.
        /// </summary>
        void HideBottomBar()
        {
            // 2 Dec 2026 (phone test): the bar still showed on a Realme with the first version. It is now found through this scene's own
            // objects, hidden here, again in Start, and kept hidden (KeepBarHidden); the layout moves only once. A warning in the phone's log
            // says what happened, so a bar that comes back can be traced.
            if (hiddenBar == null)
                foreach (GameObject root in gameObject.scene.GetRootGameObjects())
                {
                    BottomActionBar found = root.GetComponentInChildren<BottomActionBar>(true);
                    if (found != null) { hiddenBar = found; break; }
                }
            if (hiddenBar == null) { Debug.LogWarning("[AR Try-On] no bottom bar found in " + gameObject.scene.name); return; }
            if (hiddenBar.gameObject.activeSelf) hiddenBar.gameObject.SetActive(false);
            if (barLaidOut || !(hiddenBar.transform is RectTransform barRt) || barRt.parent == null) return;
            barLaidOut = true;
            Transform card = barRt.parent;
            RectTransform controls = card.Find("ControlsArea") as RectTransform;
            RectTransform cameraView = card.Find("CameraViewport") as RectTransform;
            Debug.LogWarning("[AR Try-On] bottom bar hidden (parent " + card.name + ", controls " + (controls != null) + ", camera " + (cameraView != null) + ")");
            if (controls == null) return;
            float freed = controls.offsetMin.y - barRt.offsetMin.y;          // from the bar's bottom edge to the controls' bottom edge
            if (freed <= 0f) return;
            controls.offsetMin -= new Vector2(0f, freed); controls.offsetMax -= new Vector2(0f, freed);
            if (cameraView != null && Mathf.Approximately(cameraView.anchorMin.y, 0f)) cameraView.offsetMin -= new Vector2(0f, freed);
        }

        BottomActionBar hiddenBar;
        bool barLaidOut, barReturnSaid;

        /// <summary>Something switched the bar on again: it is hidden at once (said once in the log, with the frame it happened).</summary>
        void KeepBarHidden()
        {
            if (hiddenBar == null || !hiddenBar.gameObject.activeSelf) return;
            hiddenBar.gameObject.SetActive(false);
            if (!barReturnSaid) { barReturnSaid = true; Debug.LogWarning("[AR Try-On] the bottom bar was switched on again (frame " + Time.frameCount + "); hidden again"); }
        }

        void LateUpdate() { KeepBarHidden(); }

        IEnumerable<ShadeButton> AllShadeButtons()
        {
            if (productShadeButtons != null) foreach (var b in productShadeButtons) yield return b;
            if (recommendedShadeButtons != null) foreach (var b in recommendedShadeButtons) yield return b;
        }

        async void Start()
        {
            HideBottomBar();                 // again after every Awake of the scene ran (the bar's own included)
            Say(msgStarting);
            // until there is a camera picture the camera box shows a light card, never an empty dark area: the phone's own
            // question about the camera then stands over a screen that says what it is for
            ShowCameraCard();
            if (liveTracking != null) liveTracking.Begin();              // it starts the guided preview itself when tracking is not possible
            else if (cameraFeed != null) cameraFeed.StartCamera();
            ApplyIntensity();
            if (split != null && split.IsOn && liveTracking != null) liveTracking.SetCompare(true);

            if (UserProfileRepository.Cached() == null) TextSkeleton.Waiting(this);      // nothing on the phone yet: the fetched texts are bars meanwhile
            try { profile = await UserProfileRepository.Load(); } catch (Exception e) { { } }
            TextSkeleton.Ready(this);
            if (this == null) return;

            record = ProductScope.CanTryOn(ScanSession.TryOn) ? ScanSession.TryOn : null;      // make-up only
            // a scan without a kind ("") gets the kind its name says ("... Skin Tint" -> Foundation), so its colour goes on the right part
            if (record != null && string.IsNullOrWhiteSpace(record.cosmeticType)) record.cosmeticType = ProductScope.MakeupType("", record.productName);
            if (ScanSession.TryOnSet != null && ScanSession.TryOnSet.Count > 1)
            {
                look.Clear();
                foreach (ScanRecord r in ScanSession.TryOnSet) if (r != null && ProductScope.CanTryOn(r) && !look.Contains(r)) look.Add(r);
                if (look.Count > 1) { if (record == null || !look.Contains(record)) record = look[0]; } else look.Clear();
            }
            ShowProduct();
            if (record == null) OpenPicker();
        }

        // the phone's own back key always leaves the screen (closing the product picker first), even when the camera picture is wrong
        void Update()
        {
            if (!Input.GetKeyDown(KeyCode.Escape)) return;
            if (pickerPanel != null && pickerPanel.IsOpen) { pickerPanel.Hide(); return; }
            StopCamera();
            SceneNavigator.Go(backScene);
        }

        void OnDestroy()
        {
            if (cameraFeed != null) cameraFeed.Started -= OnCameraStarted;
            if (liveTracking != null) { liveTracking.ModeDecided -= OnModeDecided; liveTracking.FollowsFaceChanged -= RefreshAreaTabs; }
            // 17 Nov 2026 (owner): the product is forgotten on leaving AR Try-On, so the next visit needs a product chosen again
            ScanSession.TryOn = null;
            ScanSession.TryOnSet = null;
        }
        void StopCamera()
        {
            if (liveTracking != null) liveTracking.StopTracking();
            if (cameraFeed != null) cameraFeed.StopCamera();
        }
        void Say(string message) { if (statusText != null) statusText.text = message; }

        // ---------------------------------------------------------------------------------------
        //  The camera box before there is a picture (CameraWaitCard)
        // ---------------------------------------------------------------------------------------
        bool saidNoOnce;

        void ShowCameraCard()
        {
            if (cameraCard != null) cameraCard.Show(CameraPermission.Granted ? CameraWaitCard.State.Starting : CameraWaitCard.State.Asking);
        }

        /// <summary>Live tracking shows its picture: the card goes. (The guided preview tells through OnCameraStarted.)</summary>
        void OnModeDecided(bool live)
        {
            modeKnown = true;
            if (live && cameraCard != null) cameraCard.Hide();
            RefreshAreaTabs();
            if (!live && CurrentArea() == ShadeAdvisor.Brows) Say(msgBrowsNeedLive);
        }

        /// <summary>
        /// Which part tabs can be tapped: only the part the product is made for (when that rule is on), and Brows only while live
        /// face tracking runs (the guided preview has no brow shapes). Before the mode is known, Brows counts as possible.
        /// </summary>
        void RefreshAreaTabs()
        {
            if (areaTabs == null) return;
            string area = record != null ? ShadeAdvisor.AreaFor(record.cosmeticType) : null;
            bool guidedOnly = liveTracking == null || (modeKnown && !liveTracking.FollowsFace);
            for (int i = 0; i < ShadeAdvisor.Areas.Length; i++)
            {
                bool matching = !onlyMatchingArea || area == null || ShadeAdvisor.Areas[i] == area;
                bool drawable = ShadeAdvisor.Areas[i] != ShadeAdvisor.Brows || !guidedOnly;
                areaTabs.SetAvailable(i, matching && drawable);
            }
        }

        bool modeKnown, saidNoColour;
        string CurrentArea() => areaTabs != null ? ShadeAdvisor.Areas[Mathf.Clamp(areaTabs.SelectedIndex, 0, ShadeAdvisor.Areas.Length - 1)]
            : record != null ? ShadeAdvisor.AreaFor(record.cosmeticType) : ShadeAdvisor.Lips;

        void OnCameraStarted(bool ok, string message)
        {
            Say(ok ? msgAlign : message);
            if (cameraCard == null) return;
            if (ok) { cameraCard.Hide(); return; }
            if (!CameraPermission.Granted)
            {
                // the user said no. Android shows its question once more; after a second no it answers by itself, and only
                // the phone's settings can allow the camera
                bool settingsOnly = saidNoOnce && !CameraPermission.CanAskAgain;
                saidNoOnce = true;
                cameraCard.Show(CameraWaitCard.State.Refused, null, settingsOnly);
            }
            else cameraCard.Show(CameraWaitCard.State.Problem, message);
        }

        /// <summary>The button of the card: ask again, open the phone's settings, or try the camera again.</summary>
        void OnCameraCardAction()
        {
            if (cameraCard != null && cameraCard.OffersSettings) { CameraPermission.OpenAppSettings(); return; }
            RestartCamera();
        }

        void RestartCamera()
        {
            Say(msgStarting);
            ShowCameraCard();
            if (liveTracking != null) liveTracking.Begin();
            else if (cameraFeed != null) { cameraFeed.StopCamera(); cameraFeed.StartCamera(); }
        }

        // back from the phone's settings with the camera allowed: it starts without another tap
        void OnApplicationFocus(bool focused)
        {
            if (focused && cameraCard != null && cameraCard.Current == CameraWaitCard.State.Refused && CameraPermission.Granted) RestartCamera();
        }

        // ---------------------------------------------------------------------------------------
        void ShowProduct()
        {
            PaintProductText();
            string area = record != null ? ShadeAdvisor.AreaFor(record.cosmeticType) : ShadeAdvisor.Lips;
            if (areaTabs != null) areaTabs.Select(Array.IndexOf(ShadeAdvisor.Areas, area), false);
            RefreshAreaTabs();
            if (area == ShadeAdvisor.Brows && modeKnown && liveTracking != null && !liveTracking.FollowsFace) Say(msgBrowsNeedLive);

            // the finish: the website's texture for the product, then what the scan read, then the usual one for the kind of product
            string finish = ArTexturePreference.Choose(ListedFinishOf(record), record != null ? record.finish : null, record != null ? record.cosmeticType : null, finishNames, defaultFinish, out ArTexturePreference.Source finishSource);
            if (finishSourceText != null) finishSourceText.text = record == null ? "" : ArTexturePreference.Line(area, finish, finishSource);
            int finishIndex = Mathf.Max(0, Array.IndexOf(finishNames, finish));
            if (finishTabs != null) finishTabs.Select(finishIndex, false);
            ApplyFinish(finishIndex);
            productFinishIndex = finishIndex; wearingCard = false;
            foreach (RecommendedShadeCard c in cards) if (c != null) c.SetSelected(false);

            // the product's own shades: its listed shades only (the recognised one picked), or the colour read from its pack when the
            // database lists none (owner QA 1 Dec 2026: no unrelated or generic shades in this row)
            List<string> own = ProductShadeList(record, recogniseDistance, out int startShade);
            // a face powder is always shown in white, also one that was saved before with the colour of its box
            if (record != null && ShadeAdvisor.IsFacePowder(record.cosmeticType)) { own.Clear(); own.Add(ShadeAdvisor.PowderShade); startShade = 0; }
            GrowProductButtons(own.Count);
            Fill(productShadeButtons, own);
            ScrollToStart(productShadeButtons);
            productHasShades = own.Count > 0;
            // 4 Dec 2026 (owner: "makeup is not applied"): what reached this screen (from the scan result or the picker), in the phone log
            Debug.LogWarning(record == null ? "[AR Try-On] product: none chosen"
                : "[AR Try-On] product: " + record.productId + " \"" + record.productName + "\", kind \"" + record.cosmeticType + "\", part " + area
                  + (ShadeAdvisor.KnowsArea(record.cosmeticType) ? "" : " (kind has no part)") + ", " + own.Count + " shades, start " + startShade
                  + (own.Count > 0 ? " " + own[Mathf.Clamp(startShade, 0, own.Count - 1)] : ""));
            ApplySource();

            ShowRecommended(area);
            if (makeup != null) makeup.SetArea(area);

            // a primer or a setting spray puts no colour on the face: said, instead of painting the default part (lips)
            if (record != null && ShadeAdvisor.HasNoColour(record.cosmeticType))
            {
                selected = null;
                if (makeup != null) makeup.Clear();
                foreach (ShadeButton b in AllShadeButtons()) if (b != null) b.SetSelected(false);
                if (finishSourceText != null) finishSourceText.text = "";
                Say(msgNoColour); saidNoColour = true;
                WearTheRestOfTheLook();
                return;
            }
            // a kind of make-up with no part of the face of its own, or a product without any shade: said, nothing is painted
            bool unsupported = record != null && !ShadeAdvisor.KnowsArea(record.cosmeticType);
            if (unsupported || (record != null && own.Count == 0))
            {
                selected = null;
                if (makeup != null) makeup.Clear();
                foreach (ShadeButton b in AllShadeButtons()) if (b != null) b.SetSelected(false);
                if (unsupported && finishSourceText != null) finishSourceText.text = "";
                Say(unsupported ? msgNotSupported : msgNoShades); saidNoColour = true;
                WearTheRestOfTheLook();
                RefreshFromDatabase(record);
                return;
            }
            if (saidNoColour) { saidNoColour = false; Say(msgAlign); }      // a colour product again: the usual words come back

            // start on the recognised shade of the product (else its first); a generic recommended shade only when no product is chosen
            ShadeButton first = productShadeButtons != null && startShade >= 0 && startShade < productShadeButtons.Length && productShadeButtons[startShade] != null && productShadeButtons[startShade].HasShade
                ? productShadeButtons[startShade] : FirstWithShade(productShadeButtons);
            if (first != null && record != null) Select(first); else { selected = null; if (makeup != null) makeup.Clear(); }
            WearTheRestOfTheLook();
            RefreshFromDatabase(record);
        }

        // ---------------------------------------------------------------------------------------
        //  The scanned product's shades, fresh from the database (owner QA 1 Dec 2026)
        // ---------------------------------------------------------------------------------------
        readonly HashSet<string> refreshed = new HashSet<string>();      // products already read from the database during this visit

        /// <summary>
        /// Reads the product from the database once per visit (AR Try-On shows the phone's copy at once, so nothing waits) and, when its
        /// listing changed, shows the latest shades, codes, names, brand, name and kind. A shade the user picked stays picked.
        /// </summary>
        async void RefreshFromDatabase(ScanRecord r)
        {
            if (r == null || string.IsNullOrEmpty(r.productId) || !refreshed.Add(r.productId)) return;
            ProductData fresh;
            try { fresh = await ProductRepository.FetchFresh(r.productId); }
            catch (Exception) { return; }
            if (this == null || record != r || !ApplyListing(r, fresh)) return;
            string keep = selected != null && Array.IndexOf(productShadeButtons ?? new ShadeButton[0], selected) >= 0 ? selected.Hex : null;
            Debug.LogWarning("[AR Try-On] the product's listing changed in the database: shown again" + (keep != null ? ", keeping shade " + keep : ", no shade to keep"));   // 4 Dec 2026 diagnosis
            ShowProduct();
            if (string.IsNullOrEmpty(keep) || productShadeButtons == null) return;
            foreach (ShadeButton b in productShadeButtons)
                if (b != null && b.HasShade && string.Equals(b.Hex, keep, StringComparison.OrdinalIgnoreCase)) { if (b != selected) Select(b); break; }
        }

        /// <summary>
        /// Copies the database's current listing of a product onto the scanned record: shades (valid #RRGGBB only) with their codes and
        /// names, brand, name and kind. Only an Active product that is not in the Recycle bin counts. True when anything changed.
        /// </summary>
        public static bool ApplyListing(ScanRecord r, ProductData p)
        {
            if (r == null || p == null || p.binned || !string.Equals((p.status ?? "").Trim(), "Active", StringComparison.OrdinalIgnoreCase)) return false;
            var shades = new List<string>(); var codes = new List<string>(); var names = new List<string>();
            if (p.shades != null)
                for (int i = 0; i < p.shades.Count; i++)
                {
                    string hex = NormalHex(p.shades[i]);
                    if (hex == null || shades.Contains(hex)) continue;
                    shades.Add(hex);
                    codes.Add(p.shadeCodes != null && i < p.shadeCodes.Count ? (p.shadeCodes[i] ?? "").Trim() : "");
                    names.Add(p.shadeNames != null && i < p.shadeNames.Count ? (p.shadeNames[i] ?? "").Trim() : "");
                }
            bool changed = !Same(r.productShades, shades) || !Same(r.productShadeCodes, codes) || !Same(r.productShadeNames, names);
            r.productShades = shades; r.productShadeCodes = codes; r.productShadeNames = names;
            if (!string.IsNullOrWhiteSpace(p.brandName) && p.brandName != r.brandName) { r.brandName = p.brandName; changed = true; }
            if (!string.IsNullOrWhiteSpace(p.name) && p.name != r.productName) { r.productName = p.name; changed = true; }
            if (!string.IsNullOrWhiteSpace(p.cosmeticType) && p.cosmeticType != r.cosmeticType) { r.cosmeticType = p.cosmeticType; changed = true; }
            return changed;
        }

        static bool Same(List<string> a, List<string> b)
        {
            int na = a != null ? a.Count : 0, nb = b != null ? b.Count : 0;
            if (na != nb) return false;
            for (int i = 0; i < na; i++) if (!string.Equals(a[i] ?? "", b[i] ?? "", StringComparison.OrdinalIgnoreCase)) return false;
            return true;
        }

        /// <summary>"#c24b62", "C24B62" -> "#C24B62"; null when it is not a colour.</summary>
        static string NormalHex(string hex)
        {
            if (string.IsNullOrWhiteSpace(hex)) return null;
            string h = hex.Trim(); if (!h.StartsWith("#")) h = "#" + h;
            return h.Length == 7 && ColorUtility.TryParseHtmlString(h, out _) ? h.ToUpperInvariant() : null;
        }

        /// <summary>
        /// The shades shown for the chosen product and the one to start on. When the database lists shades, ONLY those are shown, and the
        /// shade recognised during the scan is picked: by the code read on the pack, else the listed colour nearest to the colour the camera
        /// read (when within `recognise` in CIE Lab). Without listed shades, the colour read from the pack is shown (as before). Empty = none.
        /// </summary>
        public static List<string> ProductShadeList(ScanRecord r, float recognise, out int start)
        {
            start = 0;
            var list = new List<string>();
            if (r == null) return list;
            if (r.productShades != null) foreach (string s in r.productShades) { string h = NormalHex(s); if (h != null && !list.Contains(h)) list.Add(h); }
            string scanned = NormalHex(r.shadeHex);
            if (list.Count == 0) { if (scanned != null) list.Add(scanned); return list; }

            // by the code read on the pack ("12A")
            string code = (r.shadeName ?? "").Trim();
            if (code.Length > 0 && r.productShadeCodes != null)
                for (int i = 0; i < r.productShadeCodes.Count && i < r.productShades.Count; i++)
                    if (string.Equals((r.productShadeCodes[i] ?? "").Trim(), code, StringComparison.OrdinalIgnoreCase))
                    {
                        int at = list.IndexOf(NormalHex(r.productShades[i]) ?? "");
                        if (at >= 0) { start = at; return list; }
                    }
            // by the colour the camera read
            if (scanned != null)
            {
                Vector3 seen = GlowUp.Onboarding.SkinToneMatch.Lab(ShadeAdvisor.Parse(scanned, Color.black));
                float best = float.MaxValue;
                for (int i = 0; i < list.Count; i++)
                {
                    float d = (GlowUp.Onboarding.SkinToneMatch.Lab(ShadeAdvisor.Parse(list[i], Color.black)) - seen).magnitude;
                    if (d < best) { best = d; if (d <= recognise) start = i; }
                }
            }
            return list;
        }

        /// <summary>"12A Nude Thrill" for a listed shade of the chosen product ("" when neither its code nor its name is known).</summary>
        string ShadeLabel(string hex)
        {
            if (record == null || record.productShades == null) return "";
            string h = NormalHex(hex);
            for (int i = 0; i < record.productShades.Count; i++)
            {
                if (NormalHex(record.productShades[i]) != h) continue;
                string code = record.productShadeCodes != null && i < record.productShadeCodes.Count ? (record.productShadeCodes[i] ?? "").Trim() : "";
                string name = record.productShadeNames != null && i < record.productShadeNames.Count ? (record.productShadeNames[i] ?? "").Trim() : "";
                return (code + " " + name).Trim();
            }
            return "";
        }

        /// <summary>
        /// The texture the website lists for this product today ("" = none, or not a product of the inventory). A scan saved before the
        /// website had a texture for it still gets it this way.
        /// </summary>
        static string ListedFinishOf(ScanRecord r)
        {
            if (r == null || string.IsNullOrEmpty(r.productId)) return "";
            try
            {
                ProductData product = ProductRepository.All().Find(p => p != null && p.id == r.productId);
                return product != null ? ProductFinish.Clean(product.finish) : "";
            }
            catch (Exception) { return ""; }
        }

        /// <summary>Every other product of the look goes on its own part of the face, in its first shade and its own finish.</summary>
        void WearTheRestOfTheLook()
        {
            if (makeup == null) return;
            makeup.ClearExtras();
            if (look.Count < 2) return;
            foreach (ScanRecord other in look)
            {
                if (other == null || other == record || ShadeAdvisor.HasNoColour(other.cosmeticType)) continue;
                string hex = ShadeAdvisor.IsFacePowder(other.cosmeticType) ? ShadeAdvisor.PowderShade
                    : !string.IsNullOrWhiteSpace(other.shadeHex) ? other.shadeHex
                    : other.productShades != null && other.productShades.Count > 0 ? other.productShades[0] : "";
                if (!ColorUtility.TryParseHtmlString(hex, out Color colour)) continue;
                string finish = ArTexturePreference.Choose(ListedFinishOf(other), other.finish, other.cosmeticType, finishNames, defaultFinish, out ArTexturePreference.Source _);
                makeup.SetExtra(ShadeAdvisor.AreaFor(other.cosmeticType), colour, finish);
            }
        }

        /// <summary>A tap in the picker while a look is being made: the product joins the look or leaves it (the last one has to stay).</summary>
        void ToggleInLook(ProductTileView tile)
        {
            ScanRecord r = tile.Data as ScanRecord;
            if (r == null) return;
            if (look.Contains(r))
            {
                if (look.Count <= 1) return;
                look.Remove(r);
                tile.SetSelectedForRemoval(false);
                if (record == r) record = look[look.Count - 1];
            }
            else { look.Add(r); record = r; tile.SetSelectedForRemoval(true); }
            ScanSession.TryOn = record;
            ShowProduct();
            foreach (GameObject row in pickerRows)
                if (row != null && row.TryGetComponent(out ProductTileView t) && t.Data is ScanRecord rr) t.SetSelectedForRemoval(look.Contains(rr));
        }

        /// <summary>"Trying: Infinite Blur Skin Tint (Foundation)" for the chosen product (and the look, when several are worn).</summary>
        void PaintProductText()
        {
            if (productText == null) return;
            productText.text = record == null ? productNone
                : string.Format(productFormat, record.Title, string.IsNullOrWhiteSpace(record.cosmeticType) ? "Cosmetic" : record.cosmeticType);
            if (look.Count > 1 && record != null)
                productText.text = string.Format(lookFormat, look.Count, string.Join(", ", look.ConvertAll(r => r.Title))) + System.Environment.NewLine + string.Format(productFormat, record.Title, string.IsNullOrWhiteSpace(record.cosmeticType) ? "Cosmetic" : record.cosmeticType);
        }

        // ---------------------------------------------------------------------------------------
        //  This product | Recommended for you (owner QA #6, 1 Dec 2026)
        // ---------------------------------------------------------------------------------------
        bool productHasShades;
        bool wearingCard;                   // a recommendation card's shade is on the face (not the chosen product's)
        int productFinishIndex;             // the chosen product's texture, put back when one of its own shades is chosen again
        readonly List<RecommendedShadeCard> cards = new List<RecommendedShadeCard>();
        int recommendVersion;
        string recommendKey;

        /// <summary>Shows the chosen option: the product's own shades, or the recommendation cards.</summary>
        void ApplySource()
        {
            bool recommended = sourceTabs != null && sourceTabs.SelectedIndex == 1;
            if (productShadesGroup != null) productShadesGroup.SetActive(productHasShades && !recommended);
            if (recommendedSection != null) recommendedSection.SetActive(recommended);
        }

        /// <summary>
        /// The controls under the camera are short: when "Recommended for you" is chosen, the list scrolls so the switch is at its top
        /// and the cards (with their Try On) are in view.
        /// </summary>
        void ScrollSwitchToTop()
        {
            ScrollRect list = sourceTabs != null ? sourceTabs.GetComponentInParent<ScrollRect>() : null;
            if (list == null || list.content == null || list.viewport == null) return;
            Canvas.ForceUpdateCanvases();
            RectTransform content = list.content, track = (RectTransform)sourceTabs.transform.parent;
            float room = content.rect.height - list.viewport.rect.height;
            if (room <= 0f) return;
            var corners = new Vector3[4];
            content.GetWorldCorners(corners); float contentTop = content.InverseTransformPoint(corners[1]).y;
            track.GetWorldCorners(corners); float trackTop = content.InverseTransformPoint(corners[1]).y;
            list.StopMovement();
            list.verticalNormalizedPosition = Mathf.Clamp01(1f - (contentTop - trackTop) / room);
        }

        void ShowRecommended(string area)
        {
            if (sourceTabs != null) { LoadRecommendations(area); return; }
            // a scene built before 1 Dec 2026: the old row of suggested colours
            string tone = profile != null ? profile.skinTone : "";
            Fill(recommendedShadeButtons, ShadeAdvisor.Recommend(tone, area));
            if (recommendedLabel != null) recommendedLabel.text = string.IsNullOrWhiteSpace(tone) ? recommendedNoTone : string.Format(recommendedFormat, tone);
        }

        void SaySummary(string text) { if (recommendedSummaryText != null) recommendedSummaryText.text = text; }

        /// <summary>
        /// Fills the cards for the part of the face of the chosen product: real products and shades from the database that pass the
        /// user's profile (ShadeRecommender), one per brand. Worked out again on every visit, so a changed profile or a new product
        /// in the database shows up; within a visit only when the product, its part or the profile changes.
        /// </summary>
        async void LoadRecommendations(string area)
        {
            string key = (record != null ? record.productId + "|" + record.productName : "") + "|" + area + "|"
                       + (profile != null ? profile.skinTone + "|" + profile.skinType + "|" + profile.age + "|" + string.Join(",", profile.RealAllergens()) : "");
            if (key == recommendKey) return;
            recommendKey = key;
            int version = ++recommendVersion;
            foreach (RecommendedShadeCard c in cards) if (c != null) Destroy(c.gameObject);
            cards.Clear();
            if (record == null) { SaySummary(msgRecommendedNoProduct); return; }
            if (!ShadeAdvisor.KnowsArea(record.cosmeticType) || ShadeAdvisor.HasNoColour(record.cosmeticType)) { SaySummary(msgRecommendedNoKind); return; }
            SaySummary(msgRecommendedLoading);

            List<ProductData> products;
            try { products = await ProductRepository.LoadActive(); await IngredientRepository.LoadAll(); }
            catch (Exception) { products = new List<ProductData>(); }
            if (this == null || version != recommendVersion) return;

            List<ShadeRecommender.Pick> picks = ShadeRecommender.For(profile, products, BrandRepository.All(), area, record.productId, maxRecommendedCards);
            if (recommendedCardTemplate != null && recommendedCardsContent != null)
                foreach (ShadeRecommender.Pick pick in picks)
                {
                    RecommendedShadeCard card = Instantiate(recommendedCardTemplate, recommendedCardsContent);
                    card.gameObject.name = "Recommended_" + pick.product.name;
                    card.gameObject.SetActive(true);
                    card.Bind(pick);
                    card.TryOnClicked += WearRecommended;
                    cards.Add(card);
                }
            ScrollRect row = recommendedCardsContent != null ? recommendedCardsContent.GetComponentInParent<ScrollRect>() : null;
            if (row != null && row.horizontal) { row.StopMovement(); row.horizontalNormalizedPosition = 0f; }
            SaySummary(ShadeRecommender.Summary(picks.Count, area));
        }

        /// <summary>A card's Try On: its shade goes on its part of the face at once, in the product's own texture. The chosen product stays chosen.</summary>
        void WearRecommended(RecommendedShadeCard card)
        {
            if (card == null || card.Pick == null) return;
            ShadeRecommender.Pick pick = card.Pick;
            wearingCard = true;
            selected = null;
            foreach (ShadeButton b in AllShadeButtons()) if (b != null) b.SetSelected(false);
            foreach (RecommendedShadeCard c in cards) if (c != null) c.SetSelected(c == card);
            string type = pick.product.cosmeticType;
            string finish = ArTexturePreference.Choose(pick.product.finish, null, type, finishNames, defaultFinish, out _);
            ApplyFinish(Mathf.Max(0, Array.IndexOf(finishNames, finish)));
            if (makeup != null) { makeup.SetArea(ShadeAdvisor.AreaFor(type)); makeup.SetShade(ShadeAdvisor.Parse(pick.shadeHex, Color.white)); }
            ArDebugOverlay.ShadeNote = pick.shadeHex;
            if (productText != null) productText.text = string.Format(productFormat, pick.product.name, string.IsNullOrWhiteSpace(type) ? "Cosmetic" : type);
            Say(string.Format(msgShadeFormat, pick.product.brandName + " " + (string.IsNullOrEmpty(pick.shadeLabel) ? pick.shadeHex : pick.shadeLabel)));
        }

        /// <summary>
        /// A product can have any number of shades (the website allows 100). The scene holds a few swatches; for every shade beyond them a copy
        /// of the first swatch is added to the same row, which scrolls sideways (SideScrollRect).
        /// </summary>
        void GrowProductButtons(int count)
        {
            if (productShadeButtons == null || productShadeButtons.Length == 0 || productShadeButtons[0] == null || count <= productShadeButtons.Length) return;
            ShadeButton pattern = productShadeButtons[0];
            var grown = new List<ShadeButton>(productShadeButtons);
            while (grown.Count < count)
            {
                ShadeButton copy = Instantiate(pattern, pattern.transform.parent);
                copy.name = "Shade" + (grown.Count + 1);
                copy.Clicked += Select;
                grown.Add(copy);
            }
            productShadeButtons = grown.ToArray();
        }

        /// <summary>A new product starts its row of shades at the first one.</summary>
        static void ScrollToStart(ShadeButton[] buttons)
        {
            if (buttons == null || buttons.Length == 0 || buttons[0] == null) return;
            ScrollRect row = buttons[0].GetComponentInParent<ScrollRect>();
            if (row != null && row.horizontal) { row.StopMovement(); row.horizontalNormalizedPosition = 0f; }
        }

        static void Fill(ShadeButton[] buttons, List<string> shades)
        {
            if (buttons == null) return;
            for (int i = 0; i < buttons.Length; i++)
            {
                if (buttons[i] == null) continue;
                buttons[i].Set(i < shades.Count ? shades[i] : null);
                buttons[i].SetSelected(false);
            }
        }

        static ShadeButton FirstWithShade(ShadeButton[] buttons)
        {
            if (buttons != null) foreach (var b in buttons) if (b != null && b.HasShade) return b;
            return null;
        }

        void OnAreaChanged()
        {
            string area = ShadeAdvisor.Areas[Mathf.Clamp(areaTabs.SelectedIndex, 0, ShadeAdvisor.Areas.Length - 1)];
            ShowRecommended(area);
            if (makeup != null) makeup.SetArea(area);
            // keep the chosen shade if it is one of the product's own; otherwise take the first recommended for the new area
            if (selected == null || Array.IndexOf(recommendedShadeButtons ?? new ShadeButton[0], selected) >= 0)
            {
                ShadeButton first = FirstWithShade(recommendedShadeButtons);
                if (first != null && record != null) Select(first);
            }
        }

        void Select(ShadeButton button)
        {
            // back from a recommendation card to a shade of the chosen product: its part, texture and line come back
            if (wearingCard)
            {
                wearingCard = false;
                foreach (RecommendedShadeCard c in cards) if (c != null) c.SetSelected(false);
                if (makeup != null && record != null) makeup.SetArea(ShadeAdvisor.AreaFor(record.cosmeticType));
                ApplyFinish(productFinishIndex);
                PaintProductText();
            }
            selected = button;
            foreach (ShadeButton b in AllShadeButtons()) if (b != null) b.SetSelected(b == button);
            if (makeup != null) makeup.SetShade(button.Shade);
            ArDebugOverlay.ShadeNote = DescribeShade(button);
            // a shade of the product: its code and name are said ("Shade: 12A Nude Thrill") when the database has them
            if (Array.IndexOf(productShadeButtons ?? new ShadeButton[0], button) >= 0)
            {
                string label = ShadeLabel(button.Hex);
                if (label.Length > 0) Say(string.Format(msgShadeFormat, label));
            }
        }

        /// <summary>For the debug overlay: "12A -> #B5463F" when the product's shade code is known, otherwise the hex.</summary>
        string DescribeShade(ShadeButton button)
        {
            string hex = "#" + ColorUtility.ToHtmlStringRGB(button.Shade);
            if (record == null || record.productShades == null || record.productShadeCodes == null) return hex;
            for (int i = 0; i < record.productShades.Count && i < record.productShadeCodes.Count; i++)
                if (string.Equals(record.productShades[i], hex, StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(record.productShadeCodes[i]))
                    return record.productShadeCodes[i].Trim() + " -> " + hex;
            return hex;
        }

        void ApplyFinish(int index)
        {
            if (makeup == null || finishNames == null || finishNames.Length == 0) return;
            makeup.SetFinish(finishNames[Mathf.Clamp(index, 0, finishNames.Length - 1)]);
        }

        void ApplyIntensity()
        {
            float v = intensitySlider != null ? intensitySlider.value : Mathf.Max(startIntensity, MakeupQuality.StartStrength);
            if (makeup != null) makeup.SetIntensity(v);
            if (intensityValueText != null) intensityValueText.text = Mathf.RoundToInt(v * 100f) + "%";
        }

        // ---------------------------------------------------------------------------------------
        //  Picking a saved product
        // ---------------------------------------------------------------------------------------
        void OpenPicker()
        {
            if (pickerPanel == null) return;
            pickerPanel.Show();
            if (pickerSearchInput != null) pickerSearchInput.SetTextWithoutNotify("");
            FillPicker();
            LoadInventoryForSearch();
        }

        List<ProductData> inventory;                 // the product inventory, loaded the first time the picker opens (also from the phone's copy when offline)
        async void LoadInventoryForSearch()
        {
            if (inventory != null) return;
            try { inventory = await ProductRepository.LoadActive() ?? new List<ProductData>(); }
            catch (Exception e) { { } inventory = new List<ProductData>(); }
            if (this != null && SearchWords().Length >= searchFromLetters) FillPicker();
        }

        string SearchWords() => pickerSearchInput != null ? (pickerSearchInput.text ?? "").Trim().ToLowerInvariant() : "";
        static bool Holds(string text, string words) => !string.IsNullOrEmpty(text) && text.ToLowerInvariant().Contains(words);

        /// <summary>The saved make-up (narrowed by the search), then make-up from the inventory that the search finds.</summary>
        void FillPicker()
        {
            foreach (var r in pickerRows) if (r != null) Destroy(r);
            pickerRows.Clear();

            string words = SearchWords();
            // "try on all": only the products of the list the user swiped from; otherwise the saved scans (skin care, hair and body products cannot be tried on)
            bool fromSet = ScanSession.TryOnSet != null && ScanSession.TryOnSet.Count > 0;
            List<ScanRecord> saved = fromSet ? ScanSession.TryOnSet.FindAll(ProductScope.CanTryOn) : ScanHistoryRepository.Active().FindAll(ProductScope.CanTryOn);
            if (words.Length > 0) saved = saved.FindAll(r => Holds(r.Title, words) || Holds(r.brandName, words) || Holds(r.cosmeticType, words));

            // not scanned yet: the product can be searched for in the inventory by hand
            if (!fromSet && words.Length >= Mathf.Max(1, searchFromLetters) && inventory != null)
            {
                int found = 0;
                foreach (ProductData product in inventory)
                {
                    if (found >= maximumSearchResults) break;
                    if (product == null || string.IsNullOrWhiteSpace(product.name)) continue;
                    if (!Holds(product.name, words) && !Holds(product.brandName, words) && !Holds(product.cosmeticType, words)) continue;
                    if (saved.Exists(r => string.Equals(r.productId, product.id) || string.Equals((r.productName ?? "").Trim(), product.name.Trim(), StringComparison.OrdinalIgnoreCase))) continue;
                    ScanRecord made;
                    try
                    {
                        made = ProductAnalysisEngine.Analyse(product.ingredients ?? new List<string>(), "", profile ?? new UserProfileData(), null, product.name, product.brandName, product.cosmeticType);
                    }
                    catch (Exception e) { { } continue; }
                    made.source = "recommendation"; made.brandId = product.brandId; made.productId = product.id;
                    made.productShades = new List<string>(product.shades ?? new List<string>());
                    made.productShadeCodes = new List<string>(product.shadeCodes ?? new List<string>());
                    made.productShadeNames = new List<string>(product.shadeNames ?? new List<string>());
                    made.finish = ProductFinish.Clean(product.finish);
                    if (string.IsNullOrEmpty(made.shadeHex) && made.productShades.Count > 0) made.shadeHex = made.productShades[0];
                    if (!ProductScope.CanTryOn(made)) continue;
                    saved.Add(made); found++;
                }
            }

            if (pickerTileTemplate != null && pickerContent != null)
                foreach (ScanRecord r in saved)
                {
                    ProductTileView tile = Instantiate(pickerTileTemplate, pickerContent);
                    tile.gameObject.name = "Pick_" + r.Title;
                    tile.gameObject.SetActive(true);
                    tile.Bind(r, r.Title, r.brandName, string.IsNullOrWhiteSpace(r.cosmeticType) ? "Cosmetic" : r.cosmeticType, typeIcons != null ? typeIcons.For(r.cosmeticType) : null);
                    if (fromSet)
                    {
                        if (look.Count == 0 && record != null) look.Add(record);
                        tile.SetSelectedForRemoval(look.Contains(r));
                        tile.Clicked += ToggleInLook; tile.TryOnClicked += ToggleInLook;
                    }
                    else { tile.Clicked += Pick; tile.TryOnClicked += Pick; }
                    pickerRows.Add(tile.gameObject);
                }
            if (fromSet && saved.Count > 1 && pickerEmptyText != null) { pickerEmptyText.gameObject.SetActive(true); pickerEmptyText.text = lookPickHint; }
            else if (pickerEmptyText != null) { pickerEmptyText.gameObject.SetActive(saved.Count == 0); pickerEmptyText.text = words.Length > 0 ? msgNothingFound : msgNoMakeup; }
        }

        void Pick(ProductTileView tile)
        {
            record = tile.Data as ScanRecord;
            ScanSession.TryOn = record;
            if (pickerPanel != null) pickerPanel.Hide();
            ShowProduct();
        }
    }
}
