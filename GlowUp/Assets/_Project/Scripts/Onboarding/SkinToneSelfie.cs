using System.Collections.Generic;
using GlowUp.AppSettings;
using GlowUp.Common;
using GlowUp.Scan;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace GlowUp.Onboarding
{
    /// <summary>
    /// "Find my tone with a selfie" on Step 3 (panel revision, 22 Nov 2026; flow redone 24 Nov 2026).
    ///  1. The user agrees first (what is read, what is kept).
    ///  2. The FRONT camera shows a live picture through the same camera component as the AI Smart Scan screen (CameraFeedController),
    ///     with no scan grid and no moving line. Tap Take photo.
    ///  3. The picture freezes and the panel SHOWS HOW the tone was found: a box on the photo marks the part of the face that was read, then
    ///     two swatches: the skin colour found there, and the nearest of the six tones (SkinToneMatch, measured in CIE Lab).
    ///  4. "Use tone" selects that tone tile and closes; "Retake" goes back to the live picture. The user can still pick another tile:
    ///     lighting changes what a camera sees.
    /// The picture is kept small in the app's own folder on THIS phone and never sent anywhere (no AI, no database). "Delete my selfie" removes it.
    /// Every object is in the scene (SelfiePanel) so it can be restyled; every sentence is a field.
    /// </summary>
    public class SkinToneSelfie : MonoBehaviour
    {
        [Header("On the page")]
        [SerializeField] private Button openButton;
        [SerializeField] private TileSelectionGroup toneGroup;
        [Header("The pop-up (SelfiePanel)")]
        [SerializeField] private OverlayPanel panel;
        [SerializeField] private CameraFeedController cameraFeed;
        [Tooltip("The frozen photo shown after Take photo (same size as the live view)")]
        [SerializeField] private RawImage resultImage;
        [Tooltip("The box drawn on the frozen photo: the part of the face that was read")]
        [SerializeField] private RectTransform sampleBox;
        [SerializeField] private GameObject resultRow;
        [SerializeField] private Image foundSwatch;
        [SerializeField] private Image toneSwatch;
        [SerializeField] private TextMeshProUGUI foundLabel;
        [SerializeField] private TextMeshProUGUI toneLabel;
        [SerializeField] private TextMeshProUGUI statusText;
        [Tooltip("Take photo; after a photo it reads \"Use tone\"")]
        [SerializeField] private Button takeButton;
        [Tooltip("Close; after a photo it reads \"Retake\"")]
        [SerializeField] private Button closeButton;
        [SerializeField] private Button deleteButton;
        [Tooltip("Asks for the user's agreement before the camera starts (ConfirmDialog)")]
        [SerializeField] private ConfirmDialog consentDialog;

        [Header("Words")]
        [SerializeField] private string consentTitle = "Use a selfie?";
        [TextArea(3, 6)] [SerializeField] private string consentBody = "GlowUp reads the colour of the skin in the middle of one photo to suggest a skin tone. The photo is kept small in your profile on this phone only: it is not sent to the AI or to the database. You can delete it at any time, and the suggestion is yours to change.";
        [SerializeField] private string consentAgree = "I agree";
        [SerializeField] private string consentCancel = "Cancel";
        [SerializeField] private string msgGuide = "Face the window or a lamp, take off glasses, and keep your face in the middle. Then tap Take photo.";
        [SerializeField] private string msgStarting = "Starting the front camera...";
        [SerializeField] private string msgNoCamera = "The camera is not available. Allow it in the phone settings, or choose the tone yourself.";
        [SerializeField] private string msgResult = "GlowUp read the box on your face. Your skin looks like {0}. Tap Use tone, or Retake if the light was poor.";
        [SerializeField] private string msgFoundLabel = "Skin colour found";
        [SerializeField] private string msgToneLabel = "Closest tone: {0}";
        [SerializeField] private string msgKept = "The photo is kept on this phone.";
        [SerializeField] private string msgDeleted = "Your selfie was deleted from this phone.";
        [SerializeField] private string wordTake = "Take photo", wordUse = "Use tone", wordClose = "Close", wordRetake = "Retake";

        /// <summary>The middle part of the picture that is read, as fractions of its width (the height follows, so the box is square).</summary>
        const float BoxLeft = 0.36f, BoxWidth = 0.28f;
        const string ConsentKey = "glowup.selfie.consent";

        [SerializeField] private AutoBrighten brighten;     // 24 Nov 2026: the sun button (live veil; evens out the photo shown after the capture)

        [Header("28 Nov 2026: camera flip, flashlight in the dark, pick the area yourself")]
        [Tooltip("Switches between the front (selfie) and the back camera")]
        [SerializeField] private Button flipButton;
        [Tooltip("The flashlight button (back camera only). It also comes on by itself when the picture is dark.")]
        [SerializeField] private Button lightButton;
        [SerializeField] private Image lightIcon;
        [Tooltip("The outline drawn where the user tapped the photo (switched off until a tap)")]
        [SerializeField] private RectTransform pickBox;
        [Range(0.05f, 0.5f)] [SerializeField] private float darkBelow = 0.22f;
        [SerializeField] private string msgPickHint = "Not right? Tap the photo on your cheek or forehead to read that spot instead.";
        [SerializeField] private string msgPicked = "GlowUp read the spot you tapped. Your skin looks like {0}. Tap Use tone, or tap another spot.";
        [SerializeField] private string msgDarkLight = "It's dark here, so the flashlight is on.";
        [SerializeField] private string msgBackCamera = "Back camera: ask someone to take the photo, or use a mirror. Keep the face in the middle.";
        [Header("1 Dec 2026: read forehead and cheeks, say when the photo cannot be trusted")]
        [SerializeField] private string msgReading = "Reading your skin...";
        [SerializeField] private string msgNoFace = "No face found. Hold your face in the middle, close enough to fill the oval, and take the photo again.";
        [SerializeField] private string msgTooDark = "It's too dark to read your skin. Move to a window or a bright lamp and take the photo again.";
        [SerializeField] private string msgTooBright = "Too much glare on your face. Step out of direct light and take the photo again.";
        [SerializeField] private string msgUneven = "One side of your face is in shadow. Face the light straight on and take the photo again.";
        [SerializeField] private string msgNotSkin = "GlowUp could not see skin there. Keep your face in the middle, with nothing over it, and try again.";
        [SerializeField] private string msgNearBorder = "Your skin is between two tones. Pick the tile that looks closer if this one seems off.";
        [Tooltip("The size of each skin patch read on the forehead and cheeks, as a share of the face width")]
        [Range(0.03f, 0.15f)] [SerializeField] private float patchShare = 0.07f;

        GlowUp.AR.FaceLandmarkReader faceReader;   // the phone's face finder (null in the Editor and on old phones: the middle box is read then)
        bool reading;                     // a photo is being read: no second Take meanwhile
        Vector3 lastGain = Vector3.one;   // the light correction of the photo shown (used again for a tapped spot)

        float nextLightCheck;
        Texture2D enhanced;               // the brightened copy of the frozen photo, while Auto brighten is on
        Texture2D frozen;                 // the photo shown on the result card (destroyed when the card closes)
        int foundIndex = -1;              // the tone tile that fits; -1 = no result yet
        bool cameraReady;

        bool ShowingResult => foundIndex >= 0;

        void Awake()
        {
            if (openButton != null) openButton.onClick.AddListener(Open);
            if (takeButton != null) takeButton.onClick.AddListener(OnRight);
            if (closeButton != null) closeButton.onClick.AddListener(OnLeft);
            if (flipButton != null) flipButton.onClick.AddListener(Flip);
            if (lightButton != null) lightButton.onClick.AddListener(() => SetLight(!Flashlight.IsOn, false));
            if (deleteButton != null) deleteButton.onClick.AddListener(DeletePhoto);
            if (panel != null) panel.Closed += Reset;
            if (cameraFeed != null) cameraFeed.Started += OnCameraStarted;
            if (brighten != null) brighten.Changed += OnBrighten;
            // 2 Dec 2026 (owner): the photo is taken at once, without the press animation (lift, sweeping squares, glow) on Take photo.
            // A switched-off PressSweepEffect gets no taps from the EventSystem, so it plays nothing; the button itself works as before.
            if (takeButton != null && takeButton.TryGetComponent(out PressSweepEffect takeAnimation)) takeAnimation.enabled = false;
            RefreshDelete();
        }

        /// <summary>
        /// The camera's icons (switch camera, flashlight, sun) belong to the LIVE picture only (2 Dec 2026, owner): they are hidden
        /// while a taken photo and its result are on screen, and come back with Retake. The flashlight still shows only on the back
        /// camera once it is running (OnCameraStarted).
        /// </summary>
        void ShowCameraIcons(bool live)
        {
            if (flipButton != null) flipButton.gameObject.SetActive(live);
            // the sun on the front camera works the phone's screen; where that cannot be done (the Editor) it is hidden on the front camera
            if (brighten != null) brighten.ShowButton(live && (ScreenLightWorks || !FrontWanted));
            if (!live && lightButton != null) lightButton.gameObject.SetActive(false);
            Transform focus = FocusHost;
            if (focus != null) focus.gameObject.SetActive(live);       // the padlock and its note: its own script shows it only when the camera can lock focus
        }

        // ---------------------------------------------------------------------------------------
        //  2 Dec 2026 (owner): the camera icons in one column on the right, and the sun lights the face with the SCREEN
        // ---------------------------------------------------------------------------------------
        [Header("2 Dec 2026: camera icons in one column on the right")]
        [Tooltip("Space between two icons of the column (pixels of the canvas)")]
        [SerializeField] private float iconGap = 20f;
        [Tooltip("Space between the column and the top and right edges of the camera picture")]
        [SerializeField] private float iconMargin = 24f;

        bool screenLit;
        bool photoFront;                // the photo on screen came from the front camera                 // the phone's screen is turned up for the front camera
        float screenLevelBefore = -1f;  // iPhone only: the level to put back (Android hands the brightness back to the phone)
        Transform focusHost;

        bool FrontWanted => cameraFeed != null && cameraFeed.WantsFrontCamera;
        static bool ScreenLightWorks => Application.platform == RuntimePlatform.Android || Application.platform == RuntimePlatform.IPhonePlayer;
        Transform FocusHost
        {
            get
            {
                if (focusHost == null && cameraFeed != null && cameraFeed.Viewport != null) focusHost = cameraFeed.Viewport.Find("FocusAssistant");
                return focusHost;
            }
        }

        /// <summary>
        /// Top to bottom on the right of the camera picture: sun, switch camera, flashlight, padlock (the order of how often each is
        /// used; the sun and the switch stay in the same place on both cameras). Hidden icons leave no gap. Same size and spacing.
        /// </summary>
        void LayoutCameraIcons()
        {
            RectTransform sun = brighten != null ? brighten.ButtonRect : null;
            RectTransform lockRect = FocusHost != null ? FocusHost.Find("FocusLockButton") as RectTransform : null;
            RectTransform[] column = { sun, flipButton != null ? flipButton.transform as RectTransform : null, lightButton != null ? lightButton.transform as RectTransform : null, lockRect };
            float y = -iconMargin;
            foreach (RectTransform icon in column)
            {
                if (icon == null || !icon.gameObject.activeInHierarchy) continue;
                Vector2 size = icon.rect.size.sqrMagnitude > 1f ? icon.rect.size : new Vector2(92f, 92f);
                icon.anchorMin = icon.anchorMax = icon.pivot = new Vector2(1f, 1f);
                icon.sizeDelta = size;
                Vector2 at = new Vector2(-iconMargin, y);
                if (icon.anchoredPosition != at) icon.anchoredPosition = at;
                y -= size.y + iconGap;
            }
        }

        void LateUpdate() { if (panel == null || panel.IsOpen) LayoutCameraIcons(); }

        /// <summary>
        /// Front camera with the sun on: this app's window goes to full brightness, so the screen lights the face. No white veil and no
        /// brightened copy of the photo (they would change the colours the skin tone is read from). The phone's own brightness comes
        /// back when the sun is switched off, on the back camera, after the photo, when Find My Tone closes or the app is left.
        /// </summary>
        void UpdateScreenLight()
        {
            bool want = ScreenLightWorks && brighten != null && brighten.On && FrontWanted && !ShowingResult && isActiveAndEnabled
                        && (panel == null || panel.IsOpen) && Application.isFocused;
            if (want == screenLit) return;
            screenLit = want;
            if (want)
            {
#if UNITY_IOS && !UNITY_EDITOR
                screenLevelBefore = ScreenBrightnessBoost.ReadPhoneBrightness();
#endif
                ScreenBrightnessBoost.SetWindowBrightness(1f);
            }
            else
            {
                ScreenBrightnessBoost.SetWindowBrightness(-1f);       // Android: the phone (and its automatic brightness) is in charge again
#if UNITY_IOS && !UNITY_EDITOR
                if (screenLevelBefore >= 0f) Screen.brightness = screenLevelBefore;
#endif
                screenLevelBefore = -1f;
            }
        }

        /// <summary>The white veil over the live picture: only for the back camera (the front camera has the screen light instead).</summary>
        void RefreshVeil()
        {
            if (brighten != null) brighten.ShowVeil(!ShowingResult && !FrontWanted);
        }

        void OnDisable() { if (screenLit) ForceScreenOff(); }
        void OnApplicationFocus(bool focused) { if (!focused) { if (screenLit) ForceScreenOff(); } else UpdateScreenLight(); }
        void ForceScreenOff()
        {
            ScreenBrightnessBoost.SetWindowBrightness(-1f);
#if UNITY_IOS && !UNITY_EDITOR
            if (screenLevelBefore >= 0f) Screen.brightness = screenLevelBefore;
#endif
            screenLevelBefore = -1f; screenLit = false;
        }

        void OnDestroy()
        {
            if (cameraFeed != null) cameraFeed.Started -= OnCameraStarted;
            if (brighten != null) brighten.Changed -= OnBrighten;
            Reset();
        }

        void Open()
        {
            bool agreed = false;
            try { agreed = PlayerPrefs.GetInt(ConsentKey, 0) == 1; } catch (System.Exception) { }
            if (agreed || consentDialog == null) { StartLive(); return; }
            consentDialog.Ask(consentTitle, consentBody, consentAgree, () =>
            {
                try { PlayerPrefs.SetInt(ConsentKey, 1); PlayerPrefs.Save(); } catch (System.Exception) { }
                StartLive();
            }, false, consentCancel);
        }

        /// <summary>The live front-camera picture (also used by Retake).</summary>
        void StartLive()
        {
            ClearResult();
            cameraReady = false;
            ShowCameraIcons(true);
            RefreshVeil();
            if (panel != null && !panel.IsOpen) panel.Show();
            UpdateScreenLight();
            Say(msgStarting);
            SetWords();
            // the face finder loads its model while the user gets ready for the photo
            if (faceReader == null) faceReader = GlowUp.AR.FaceLandmarkReader.Begin(out _);
            if (cameraFeed != null) cameraFeed.StartCamera(); else Say(msgNoCamera);
        }

        void OnCameraStarted(bool ok, string message)
        {
            if (this == null || ShowingResult) return;
            cameraReady = ok;
            bool back = cameraFeed != null && !cameraFeed.IsFrontCamera;
            Say(ok ? (back ? msgBackCamera : msgGuide) : (string.IsNullOrEmpty(message) ? msgNoCamera : message));
            if (lightButton != null) lightButton.gameObject.SetActive(ok && back && Flashlight.Available);
            ShowCameraIcons(true); RefreshVeil(); UpdateScreenLight();
            nextLightCheck = Time.unscaledTime + 1f;
            SetWords();
        }

        void Flip()
        {
            if (cameraFeed == null || ShowingResult) return;
            SetLight(false, true);
            if (lightButton != null) lightButton.gameObject.SetActive(false);
            Say(msgStarting);
            cameraFeed.UseFront(!cameraFeed.WantsFrontCamera);
            ShowCameraIcons(true); RefreshVeil(); UpdateScreenLight();      // the screen light is for the front camera only
        }

        void SetLight(bool on, bool quiet)
        {
            if (on == Flashlight.IsOn) return;
            Flashlight.TrySet(on, out _);
            if (lightIcon != null) lightIcon.color = Flashlight.IsOn ? new Color(1f, 0.85f, 0.35f) : Color.white;
            if (on && Flashlight.IsOn && !quiet) Say(msgDarkLight);
        }

        void Update()
        {
            // the back camera in a dark room: the flashlight comes on by itself (checked once a second)
            if (cameraFeed != null && cameraFeed.IsPlaying && !cameraFeed.IsFrontCamera && !ShowingResult && Time.unscaledTime >= nextLightCheck)
            {
                nextLightCheck = Time.unscaledTime + 1f;
                float light = cameraFeed.Brightness();
                if (light >= 0f && light < darkBelow && !Flashlight.IsOn && Flashlight.Available) SetLight(true, false);
            }
            // after the photo: press, hold and drag the guide over the photo (2 Dec 2026, owner; it was a tap per spot before). The box
            // follows the finger every frame, kept inside the photo; the spot is read at most every dragReadSeconds and once on release.
            if (ShowingResult && frozen != null && resultImage != null) DragGuide();
        }

        [Header("2 Dec 2026: the sampling guide is dragged over the photo")]
        [Tooltip("While dragging, the spot under the guide is read at most this often (seconds); it is read again when the finger lifts")]
        [Range(0.02f, 0.3f)] [SerializeField] private float dragReadSeconds = 0.05f;
        [Tooltip("Width of the white and the dark rings around the guide's coloured outline (pixels of the canvas), so it shows on light and on dark skin")]
        [Range(1f, 8f)] [SerializeField] private float guideRing = 3f;
        const string MsgDragHint = "Not right? Drag the box to your cheek or forehead to read that spot instead.";
        const string MsgDragged = "GlowUp read the spot in the box. Your skin looks like {0}. Tap Use tone, or drag the box to another spot.";
        bool dragging, guideStyled;
        float nextDragRead;
        Vector2 lastDragSpot = new Vector2(-1f, -1f);
        Color32[] frozenPixels;           // the frozen photo's pixels, copied once, so dragging never copies the whole photo again

        void DragGuide()
        {
            bool down = Input.GetMouseButton(0);
            if (!down)
            {
                if (dragging) { dragging = false; ReadSpot(lastDragSpot.x, lastDragSpot.y, true); }      // the last spot, read for sure
                return;
            }
            Camera eye = resultImage.canvas != null && resultImage.canvas.renderMode != RenderMode.ScreenSpaceOverlay ? resultImage.canvas.worldCamera : null;
            RectTransform rt = resultImage.rectTransform;
            // a drag starts only on the photo (the buttons under it stay buttons); once started it follows the finger anywhere, clamped
            if (!dragging && !(Input.GetMouseButtonDown(0) && RectTransformUtility.RectangleContainsScreenPoint(rt, Input.mousePosition, eye))) return;
            if (!RectTransformUtility.ScreenPointToLocalPointInRectangle(rt, Input.mousePosition, eye, out Vector2 local)) return;
            Rect r = rt.rect;
            var spot = new Vector2(Mathf.Clamp01(Mathf.InverseLerp(r.xMin, r.xMax, local.x)), Mathf.Clamp01(Mathf.InverseLerp(r.yMin, r.yMax, local.y)));
            bool starting = !dragging;
            dragging = true;
            if (!starting && (spot - lastDragSpot).sqrMagnitude < 0.000001f) return;
            lastDragSpot = spot;
            bool read = starting || Time.unscaledTime >= nextDragRead;
            if (read) nextDragRead = Time.unscaledTime + dragReadSeconds;
            ReadSpot(spot.x, spot.y, read);
        }

        /// <summary>The guide: the coloured outline of the scene with a white and a dark ring around it, so it shows on any skin.</summary>
        void StyleGuide()
        {
            if (guideStyled || pickBox == null) return;
            guideStyled = true;
            foreach (Image ring in pickBox.GetComponentsInChildren<Image>(true))
            {
                if (ring.transform == pickBox) continue;                               // the box itself is clear; its child is the outline
                var white = ring.gameObject.AddComponent<UnityEngine.UI.Outline>();
                white.effectColor = new Color(1f, 1f, 1f, 0.95f); white.effectDistance = new Vector2(guideRing, -guideRing); white.useGraphicAlpha = false;
                var dark = ring.gameObject.AddComponent<UnityEngine.UI.Outline>();
                dark.effectColor = new Color(0f, 0f, 0f, 0.6f); dark.effectDistance = new Vector2(guideRing * 2f, -guideRing * 2f); dark.useGraphicAlpha = false;
            }
        }

        /// <summary>The guide's square around a spot (fractions of the photo), kept inside the photo.</summary>
        void GuideAround(float u, float v, out float left, out float bottom, out float bw, out float bh)
        {
            int w = frozen.width, h = frozen.height;
            bw = BoxWidth * 0.6f; bh = Mathf.Clamp(bw * w / Mathf.Max(1, h), 0.04f, 0.6f);
            left = Mathf.Clamp(u - bw / 2f, 0f, 1f - bw); bottom = Mathf.Clamp(v - bh / 2f, 0f, 1f - bh);
        }

        void PlaceGuide(float left, float bottom, float bw, float bh)
        {
            if (pickBox == null) return;
            StyleGuide();
            pickBox.anchorMin = new Vector2(left, bottom); pickBox.anchorMax = new Vector2(left + bw, bottom + bh);
            pickBox.offsetMin = pickBox.offsetMax = Vector2.zero;
            if (!pickBox.gameObject.activeSelf) pickBox.gameObject.SetActive(true);
        }

        /// <summary>Moves the guide to a spot (fractions of the photo) and, when <paramref name="read"/>, shows the tone found inside it.</summary>
        void ReadSpot(float u, float v, bool read)
        {
            if (frozen == null) return;
            GuideAround(u, v, out float left, out float bottom, out float bw, out float bh);
            PlaceGuide(left, bottom, bw, bh);
            if (!read) return;
            int w = frozen.width, h = frozen.height;
            if (frozenPixels == null || frozenPixels.Length != w * h) frozenPixels = frozen.GetPixels32();
            Color32[] all = frozenPixels;
            var points = new List<Color32>();
            int x0 = (int)(w * left), x1 = (int)(w * (left + bw)), y0 = (int)(h * bottom), y1 = (int)(h * (bottom + bh));
            for (int y = y0; y < y1; y += 2) for (int x = x0; x < x1; x += 2) points.Add(all[y * w + x]);
            if (points.Count == 0) return;
            // the same reading as the photo (glare, shadow and the light's colour left out); a spot that is not skin changes nothing
            SkinToneMatch.ToneReading spot = SkinToneMatch.Read(new List<IList<Color32>> { points }, lastGain, -1f);
            if (spot.problem != SkinToneMatch.ReadProblem.None) { Say(MessageFor(spot.problem)); return; }
            Color32 found = spot.colour;
            foundIndex = spot.index;
            string tone = SkinToneMatch.Names[foundIndex];
            if (foundSwatch != null) foundSwatch.color = found;
            if (toneSwatch != null) toneSwatch.color = SkinToneMatch.Palette[foundIndex];
            if (toneLabel != null) toneLabel.text = string.Format(msgToneLabel, tone);
            Say(string.Format(MsgDragged, tone) + (spot.nearBorder ? " " + msgNearBorder : ""));
        }

        string MessageFor(SkinToneMatch.ReadProblem problem)
        {
            switch (problem)
            {
                case SkinToneMatch.ReadProblem.NoFace: return msgNoFace;
                case SkinToneMatch.ReadProblem.TooDark: return msgTooDark;
                case SkinToneMatch.ReadProblem.TooBright: return msgTooBright;
                case SkinToneMatch.ReadProblem.UnevenLight: return msgUneven;
                default: return msgNotSkin;
            }
        }

        // the two buttons change their words with the step: [Close | Take photo] before a photo, [Retake | Use tone] after it
        void OnLeft() { if (ShowingResult) StartLive(); else Close(); }
        void OnRight() { if (ShowingResult) UseTone(); else Take(); }

        void Take()
        {
            if (reading) return;
            if (cameraFeed == null || !cameraFeed.IsPlaying) { Say(msgNoCamera); return; }
            photoFront = cameraFeed.IsFrontCamera;
            Texture2D photo = cameraFeed.CaptureUpright(cameraFeed.Viewport, 720);
            if (photo == null) { Say(msgNoCamera); return; }
            StartCoroutine(ReadPhoto(photo));
        }

        /// <summary>
        /// Finds the face on the photo, reads the forehead and both cheeks, and shows the tone. When the photo cannot be trusted
        /// (no face, too dark, glare, one side in shadow, no skin) NO tone is given: the camera stays on and the user is told why.
        /// Without the face finder (the Editor, an old phone) the box in the middle is read, with the same checks.
        /// </summary>
        System.Collections.IEnumerator ReadPhoto(Texture2D photo)
        {
            reading = true; SetWords(); Say(msgReading);
            int w = photo.width, h = photo.height;
            Color32[] all = photo.GetPixels32();         // rows from the BOTTOM

            float[] face = null;
            bool finderWorked = false;
            if (faceReader != null)
            {
                float until = Time.unscaledTime + 4f;
                while (faceReader.State == GlowUp.AR.FaceLandmarkReader.Status.Starting && Time.unscaledTime < until) yield return null;
                if (faceReader.State == GlowUp.AR.FaceLandmarkReader.Status.Ready)
                {
                    var argb = new int[w * h];               // the finder wants rows from the TOP, one ARGB number per pixel
                    for (int y = 0; y < h; y++)
                        for (int x = 0; x < w; x++)
                        {
                            Color32 c = all[(h - 1 - y) * w + x];
                            argb[y * w + x] = (255 << 24) | (c.r << 16) | (c.g << 8) | c.b;
                        }
                    faceReader.TryTake(out _);               // an older answer is dropped
                    bool sent = false;
                    while (!sent && Time.unscaledTime < until + 1.5f) { sent = faceReader.Look(argb, w, h); if (!sent) yield return null; }
                    float answerBy = Time.unscaledTime + 2f;
                    while (sent && Time.unscaledTime < answerBy)
                    {
                        if (faceReader.TryTake(out float[] p)) { face = p; finderWorked = true; break; }
                        yield return null;
                    }
                }
            }
            if (this == null) yield break;

            // the patches that are read, and the box drawn on the photo around them (fractions of the photo, from the bottom left)
            var patches = new List<IList<Color32>>();
            var around = new List<Color32>();
            Rect shown;
            if (finderWorked && GlowUp.AR.GuidedFaceShapes.IsFace(face))
            {
                float minX = 1f, maxX = 0f, minY = 1f, maxY = 0f;
                foreach (int i in GlowUp.AR.GuidedFaceShapes.FaceOval)
                {
                    minX = Mathf.Min(minX, face[i * 3]); maxX = Mathf.Max(maxX, face[i * 3]);
                    minY = Mathf.Min(minY, face[i * 3 + 1]); maxY = Mathf.Max(maxY, face[i * 3 + 1]);
                }
                int half = Mathf.Max(4, Mathf.RoundToInt((maxX - minX) * w * patchShare));
                float pMinX = 1f, pMaxX = 0f, pMinY = 1f, pMaxY = 0f;
                // forehead, one cheek, the other cheek (GuidedFaceShapes.SkinPoints; the chin is left out: a beard or a shadow)
                for (int k = 0; k < 3; k++)
                {
                    int i = GlowUp.AR.GuidedFaceShapes.SkinPoints[k];
                    int cx = Mathf.RoundToInt(face[i * 3] * w), cy = Mathf.RoundToInt((1f - face[i * 3 + 1]) * h);
                    patches.Add(Pixels(all, w, h, cx - half, cy - half, cx + half, cy + half, 2));
                    pMinX = Mathf.Min(pMinX, (cx - half) / (float)w); pMaxX = Mathf.Max(pMaxX, (cx + half) / (float)w);
                    pMinY = Mathf.Min(pMinY, (cy - half) / (float)h); pMaxY = Mathf.Max(pMaxY, (cy + half) / (float)h);
                }
                shown = Rect.MinMaxRect(Mathf.Clamp01(pMinX), Mathf.Clamp01(pMinY), Mathf.Clamp01(pMaxX), Mathf.Clamp01(pMaxY));
                // around the face (a little wider than the face oval): the light's colour is judged there
                float padX = (maxX - minX) * 0.15f, padY = (maxY - minY) * 0.15f;
                int fx0 = (int)((minX - padX) * w), fx1 = (int)((maxX + padX) * w);
                int fy0 = (int)((1f - maxY - padY) * h), fy1 = (int)((1f - minY + padY) * h);
                for (int y = 0; y < h; y += 4)
                    for (int x = 0; x < w; x += 4)
                        if (x < fx0 || x > fx1 || y < fy0 || y > fy1) around.Add(all[y * w + x]);
            }
            else if (finderWorked)
            {
                // the finder looked and saw no face: no guess
                Fail(photo, SkinToneMatch.ReadProblem.NoFace);
                yield break;
            }
            else
            {
                // no face finder here: the square in the middle of the picture (where a face held in the middle has its cheeks)
                float heightFraction = Mathf.Clamp(BoxWidth * w / Mathf.Max(1, h), 0.05f, 0.9f);
                float boxBottom = 0.5f - heightFraction / 2f;
                int x0 = (int)(w * BoxLeft), x1 = (int)(w * (BoxLeft + BoxWidth)), y0 = (int)(h * boxBottom), y1 = (int)(h * (boxBottom + heightFraction));
                patches.Add(Pixels(all, w, h, x0, y0, x1, y1, 3));
                shown = new Rect(BoxLeft, boxBottom, BoxWidth, heightFraction);
                for (int y = 0; y < h; y += 4)
                    for (int x = 0; x < w; x += 4)
                        if (x < x0 || x >= x1 || y < y0 || y >= y1) around.Add(all[y * w + x]);
            }

            float brightness = 0f; int counted = 0;
            for (int i = 0; i < all.Length; i += 16) { Color32 c = all[i]; brightness += (0.2126f * c.r + 0.7152f * c.g + 0.0722f * c.b) / 255f; counted++; }
            brightness = counted > 0 ? brightness / counted : -1f;
            lastGain = SkinToneMatch.WhiteGain(around);
            SkinToneMatch.ToneReading result = SkinToneMatch.Read(patches, lastGain, brightness);
            if (result.problem != SkinToneMatch.ReadProblem.None) { Fail(photo, result.problem); yield break; }

            reading = false;
            foundIndex = result.index;
            Color32 found = result.colour;
            string tone = SkinToneMatch.Names[foundIndex];
            float boxLeft = shown.xMin, boxRight = shown.xMax, boxBottom2 = shown.yMin, boxTop = shown.yMax;

            // the kept picture: a small square from the middle, JPEG (as before)
            int side = Mathf.Min(w, h), size = 256;
            var square = new Texture2D(size, size, TextureFormat.RGB24, false);
            for (int y = 0; y < size; y++)
                for (int x = 0; x < size; x++)
                    square.SetPixel(x, y, all[((h - side) / 2 + y * side / size) * w + (w - side) / 2 + x * side / size]);
            square.Apply();
            bool kept = SelfieStore.Save(square.EncodeToJPG(80));
            Destroy(square);
            RefreshDelete();

            // freeze the picture and show how the tone was found
            if (cameraFeed != null) cameraFeed.StopCamera();
            if (frozen != null) Destroy(frozen);
            // 24 Nov 2026 (owner: the photo came out flipped): the live selfie view is a mirror, so the kept picture is turned the same way
            if (cameraFeed != null && cameraFeed.ShowsMirrored)
            {
                for (int y = 0; y < h; y++) System.Array.Reverse(all, y * w, w);
                photo.SetPixels32(all); photo.Apply();
            }
            frozen = photo;
            if (brighten != null) brighten.ShowVeil(false);
            ShowFrozen();
            ShowCameraIcons(false);
            UpdateScreenLight();                       // the photo is taken: the phone's own brightness is back
            // the guide shows at once, in the middle of the area that was read; dragging it reads the spot inside it
            {
                float gx = (boxLeft + boxRight) / 2f, gy = (boxBottom2 + boxTop) / 2f;
                if (cameraFeed != null && cameraFeed.ShowsMirrored) gx = 1f - gx;          // the photo shown is a mirror of the one read
                ReadSpot(gx, gy, false);
            }
            if (sampleBox != null)
            {
                // the photo shown is a mirror of the one read (front camera): the box is turned the same way
                if (cameraFeed != null && cameraFeed.ShowsMirrored) { float l = 1f - boxRight; boxRight = 1f - boxLeft; boxLeft = l; }
                sampleBox.anchorMin = new Vector2(boxLeft, boxBottom2); sampleBox.anchorMax = new Vector2(boxRight, boxTop);
                sampleBox.offsetMin = sampleBox.offsetMax = Vector2.zero;
                sampleBox.gameObject.SetActive(true);
            }
            if (foundSwatch != null) foundSwatch.color = found;
            if (toneSwatch != null && foundIndex >= 0) toneSwatch.color = SkinToneMatch.Palette[foundIndex];
            if (foundLabel != null) foundLabel.text = msgFoundLabel;
            if (toneLabel != null) toneLabel.text = string.Format(msgToneLabel, tone);
            if (resultRow != null) resultRow.SetActive(true);
            Say(string.Format(msgResult, tone) + (result.nearBorder ? " " + msgNearBorder : "") + " " + MsgDragHint + (kept ? " " + msgKept : ""));
            SetLight(false, true);
            SetWords();
        }

        /// <summary>The photo could not be trusted: no tone, the reason is said, and the live camera stays on for the next try.</summary>
        void Fail(Texture2D photo, SkinToneMatch.ReadProblem problem)
        {
            reading = false;
            if (photo != null) Destroy(photo);
            Say(MessageFor(problem));
            SetWords();
        }

        /// <summary>The pixels of a rectangle of the photo (rows from the bottom), every `step`th pixel, clipped to the photo.</summary>
        static List<Color32> Pixels(Color32[] all, int w, int h, int x0, int y0, int x1, int y1, int step)
        {
            var list = new List<Color32>();
            x0 = Mathf.Clamp(x0, 0, w); x1 = Mathf.Clamp(x1, 0, w); y0 = Mathf.Clamp(y0, 0, h); y1 = Mathf.Clamp(y1, 0, h);
            for (int y = y0; y < y1; y += step) for (int x = x0; x < x1; x += step) list.Add(all[y * w + x]);
            return list;
        }

        /// <summary>The photo on the result card: evened out while Auto brighten is on, as taken otherwise. The tone was read from the untouched photo.</summary>
        void ShowFrozen()
        {
            if (resultImage == null || frozen == null) return;
            if (enhanced != null) { Destroy(enhanced); enhanced = null; }
            if (brighten != null && brighten.On && !photoFront) enhanced = AutoBrighten.Enhanced(frozen);     // front camera: lit by the screen, shown as taken
            resultImage.texture = enhanced != null ? enhanced : frozen;
            resultImage.gameObject.SetActive(true);
        }

        void OnBrighten(bool on)
        {
            if (ShowingResult) ShowFrozen(); else RefreshVeil();
            UpdateScreenLight();
        }

        void UseTone()
        {
            if (foundIndex >= 0 && toneGroup != null) toneGroup.Select(SkinToneMatch.Names[foundIndex], true);
            Close();
        }

        void DeletePhoto() { SelfieStore.Delete(); RefreshDelete(); Say(msgDeleted); }
        void RefreshDelete() { if (deleteButton != null) deleteButton.gameObject.SetActive(SelfieStore.Exists); }
        void Close() { SetLight(false, true); Reset(); if (panel != null) panel.Hide(); }
        void Say(string text) { if (statusText != null) statusText.text = text; }

        void SetWords()
        {
            SetLabel(takeButton, ShowingResult ? wordUse : wordTake);
            SetLabel(closeButton, ShowingResult ? wordRetake : wordClose);
            if (takeButton != null) takeButton.interactable = ShowingResult || (cameraReady && !reading);
        }

        static void SetLabel(Button b, string words)
        {
            if (b == null) return;
            TextMeshProUGUI label = b.GetComponentInChildren<TextMeshProUGUI>(true);
            if (label != null) label.text = words;
        }

        void ClearResult()
        {
            foundIndex = -1; frozenPixels = null; dragging = false;
            if (resultImage != null) { resultImage.texture = null; resultImage.gameObject.SetActive(false); }
            if (sampleBox != null) sampleBox.gameObject.SetActive(false);
            if (pickBox != null) pickBox.gameObject.SetActive(false);
            if (resultRow != null) resultRow.SetActive(false);
            if (frozen != null) { Destroy(frozen); frozen = null; }
            if (enhanced != null) { Destroy(enhanced); enhanced = null; }
        }

        /// <summary>The camera is released and the frozen photo dropped (the panel closes, the page goes away, or Back is pressed).</summary>
        void Reset()
        {
            StopAllCoroutines();
            reading = false;
            if (cameraFeed != null) cameraFeed.StopCamera();
            ClearResult();
            cameraReady = false;
            if (screenLit) ForceScreenOff();            // Find My Tone is closed: the phone's own brightness is back
            if (faceReader != null) { faceReader.Close(); faceReader = null; }     // the model leaves the phone's memory
        }
    }
}
