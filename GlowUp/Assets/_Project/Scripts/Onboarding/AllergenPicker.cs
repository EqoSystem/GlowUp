using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using GlowUp.Common;
using GlowUp.Data;
using GlowUp.Theme;
using TMPro;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace GlowUp.Onboarding
{
    /// <summary>
    /// Step 4 "Add allergen" (2 Dec 2026, owner): a bottom sheet that searches the ingredient database the admins curate on the
    /// website (Ingredient Curator). Only checked entries can be picked: typed words, unreviewed AI look-ups and "family only" entries
    /// are never offered, so "Hotdog" can no longer become an allergen.
    ///
    /// - The search runs on the phone's own copy of the ingredients (IngredientRepository, the copy every scan uses): nothing more is
    ///   downloaded for it, it works offline, and typing never waits for the network. It runs 0.2 s after the last key (debounce) and
    ///   shows the best 30 matches (name first, then INCI / technical name, then other names).
    /// - The search field is a copy of the scene's own text box, so it looks like the rest of GlowUp; the sheet uses the app's colours.
    /// - Ways out (docs/NAVIGATION_RULES.md rule 2): the X, Android Back, a tap on the dimmed backdrop and a swipe down. None of them adds
    ///   anything. While the list loads there is a line saying so, a 10 s limit, and Retry.
    /// </summary>
    public class AllergenPicker : MonoBehaviour
    {
        public const string MsgNoMatch = "No matching ingredient found in our database.";
        const string MsgLoading = "Loading the ingredient list...";
        const string MsgLoadFailed = "The ingredient list could not be loaded. Check the connection and tap Retry.";
        const string MsgTypeMore = "Type an ingredient name, INCI name or other name.";
        const string MsgMore = "Showing the first {0} matches. Type more letters to narrow it down.";
        const int MaxShown = 30;
        const float DebounceSeconds = 0.2f, LoadTimeoutSeconds = 10f;

        static AllergenPicker current;
        static int closedFrame = -1;

        /// <summary>True while the sheet is open, and in the frame it closed (so Android Back closes only the sheet, not the page).</summary>
        public static bool BlocksBackKey => (current != null && current.open) || closedFrame == Time.frameCount;

        RectTransform layer, card, list;
        TextMeshProUGUI title, note;
        TMP_InputField search;
        Button retry;
        CanvasGroup group;
        bool open, loading, failed;
        float searchAt = -1f, shownAt;
        Action<string> picked;
        Func<string, bool> taken;
        List<IngredientData> items;
        readonly List<GameObject> rows = new List<GameObject>();

        /// <summary>
        /// Opens the sheet. <paramref name="onPicked"/> gets the chosen ingredient's name; <paramref name="alreadyChosen"/> says whether a name is
        /// already in the user's list (shown as "Added", not offered twice). <paramref name="searchFieldPattern"/> is the scene's text box to copy.
        /// </summary>
        public static void Open(Transform anywhere, TMP_InputField searchFieldPattern, string heading, Func<string, bool> alreadyChosen, Action<string> onPicked)
        {
            Canvas canvas = anywhere != null ? anywhere.GetComponentInParent<Canvas>() : null;
            if (canvas == null) return;
            if (current == null) current = Build(canvas.rootCanvas.transform, searchFieldPattern);
            current.Show(heading, alreadyChosen, onPicked);
        }

        static AllergenPicker Build(Transform canvasRoot, TMP_InputField pattern)
        {
            ThemeProfile.Palette p = RuntimeTheme.Palette;
            TMP_Text fontFrom = canvasRoot.GetComponentInChildren<TMP_Text>(true);

            RectTransform layer = RuntimeUiKit.Rect("AllergenPickerLayer", canvasRoot);
            RuntimeUiKit.Stretch(layer);
            var sort = layer.gameObject.AddComponent<Canvas>();
            sort.overrideSorting = true; sort.sortingOrder = 7050;
            layer.gameObject.AddComponent<GraphicRaycaster>();
            var sheet = layer.gameObject.AddComponent<AllergenPicker>();
            sheet.layer = layer;
            sheet.group = layer.gameObject.AddComponent<CanvasGroup>();
            var dim = layer.gameObject.AddComponent<Image>();
            dim.color = new Color(0f, 0f, 0f, 0.5f);
            var backdrop = layer.gameObject.AddComponent<Button>();
            backdrop.transition = Selectable.Transition.None;
            backdrop.onClick.AddListener(() => { if (Time.unscaledTime - sheet.shownAt > 0.35f) sheet.Hide(); });

            // the card: bottom of the screen, 82 % of its height (room for the keyboard's results above it)
            Image cardBack = RuntimeUiKit.Box(layer, "Card", p.surface);
            cardBack.raycastTarget = true;
            sheet.card = cardBack.rectTransform;
            sheet.card.anchorMin = new Vector2(0f, 0f); sheet.card.anchorMax = new Vector2(1f, 0f); sheet.card.pivot = new Vector2(0.5f, 0f);
            sheet.card.offsetMin = new Vector2(0f, -40f); sheet.card.offsetMax = Vector2.zero;
            sheet.card.gameObject.AddComponent<SwipeDown>().sheet = sheet;

            Image grip = RuntimeUiKit.Box(sheet.card, "Grip", p.border);
            RectTransform gripRt = grip.rectTransform;
            gripRt.anchorMin = gripRt.anchorMax = gripRt.pivot = new Vector2(0.5f, 1f);
            gripRt.sizeDelta = new Vector2(120f, 12f); gripRt.anchoredPosition = new Vector2(0f, -22f);

            sheet.title = RuntimeUiKit.Label(sheet.card, "Title", "", 50, p.heading, RuntimeTheme.Font(FontRole.Heading, fontFrom), TextAlignmentOptions.MidlineLeft);
            sheet.title.fontStyle = FontStyles.Bold; sheet.title.enableWordWrapping = false;
            sheet.title.enableAutoSizing = true; sheet.title.fontSizeMin = 36; sheet.title.fontSizeMax = 50;
            RectTransform titleRt = sheet.title.rectTransform;
            titleRt.anchorMin = new Vector2(0f, 1f); titleRt.anchorMax = new Vector2(1f, 1f); titleRt.pivot = new Vector2(0f, 1f);
            titleRt.offsetMin = new Vector2(56f, -172f); titleRt.offsetMax = new Vector2(-190f, -40f);

            // X: top right, 132 x 132 (44 dp), as on every other sheet
            Image closeBack = RuntimeUiKit.Box(sheet.card, "Close", p.surfaceAlt);
            closeBack.sprite = RuntimeIcons.Circle; closeBack.type = Image.Type.Simple; closeBack.raycastTarget = true;
            RectTransform closeRt = closeBack.rectTransform;
            closeRt.anchorMin = closeRt.anchorMax = closeRt.pivot = new Vector2(1f, 1f);
            closeRt.sizeDelta = new Vector2(132f, 132f); closeRt.anchoredPosition = new Vector2(-36f, -40f);
            var close = closeBack.gameObject.AddComponent<Button>();
            close.targetGraphic = closeBack;
            close.onClick.AddListener(sheet.Hide);
            TextMeshProUGUI cross = RuntimeUiKit.Label(closeRt, "X", "×", 76, p.mainText, RuntimeTheme.Font(FontRole.Button, fontFrom));
            RuntimeUiKit.Stretch(cross.rectTransform, 0, 0, 0, 8);

            // the search box: a copy of the scene's own text box (same look), across the card under the title
            if (pattern != null)
            {
                sheet.search = Instantiate(pattern, sheet.card);
                sheet.search.name = "Search";
                sheet.search.gameObject.SetActive(true);
                sheet.search.characterLimit = 60;
                sheet.search.text = "";
                sheet.search.onValueChanged.RemoveAllListeners(); sheet.search.onEndEdit.RemoveAllListeners(); sheet.search.onSubmit.RemoveAllListeners();
                if (sheet.search.placeholder is TMP_Text hint) { hint.text = "Search ingredient name"; hint.enableWordWrapping = false; }
                var srt = (RectTransform)sheet.search.transform;
                srt.anchorMin = new Vector2(0f, 1f); srt.anchorMax = new Vector2(1f, 1f); srt.pivot = new Vector2(0.5f, 1f);
                float h = srt.rect.height > 40f ? srt.rect.height : 132f;
                srt.offsetMin = new Vector2(56f, -200f - h); srt.offsetMax = new Vector2(-56f, -200f);
                sheet.search.onValueChanged.AddListener(_ => sheet.searchAt = Time.unscaledTime + DebounceSeconds);
            }

            // the results: a scrolling column under the search box
            RectTransform view = RuntimeUiKit.Rect("View", sheet.card);
            view.anchorMin = Vector2.zero; view.anchorMax = Vector2.one;
            view.offsetMin = new Vector2(0f, 40f); view.offsetMax = new Vector2(0f, -372f);
            view.gameObject.AddComponent<RectMask2D>();
            view.gameObject.AddComponent<Image>().color = new Color(0, 0, 0, 0);
            var scroll = view.gameObject.AddComponent<ScrollRect>();
            scroll.horizontal = false; scroll.movementType = ScrollRect.MovementType.Clamped; scroll.scrollSensitivity = 40f;
            RectTransform content = RuntimeUiKit.Rect("Content", view);
            content.anchorMin = new Vector2(0f, 1f); content.anchorMax = new Vector2(1f, 1f); content.pivot = new Vector2(0.5f, 1f);
            content.offsetMin = content.offsetMax = Vector2.zero;
            var column = content.gameObject.AddComponent<VerticalLayoutGroup>();
            column.padding = new RectOffset(56, 56, 12, 56); column.spacing = 18;
            column.childControlWidth = column.childControlHeight = true; column.childForceExpandWidth = true; column.childForceExpandHeight = false;
            content.gameObject.AddComponent<ContentSizeFitter>().verticalFit = ContentSizeFitter.FitMode.PreferredSize;
            scroll.viewport = view; scroll.content = content;

            sheet.note = RuntimeUiKit.Label(content, "Note", "", 34, p.secondaryText, RuntimeTheme.Font(FontRole.Body, fontFrom), TextAlignmentOptions.TopLeft);
            sheet.list = RuntimeUiKit.Rect("Results", content);
            var listColumn = sheet.list.gameObject.AddComponent<VerticalLayoutGroup>();
            listColumn.spacing = 16; listColumn.childControlWidth = listColumn.childControlHeight = true;
            listColumn.childForceExpandWidth = true; listColumn.childForceExpandHeight = false;
            sheet.retry = RuntimeUiKit.Pill(content, "Retry", "Retry", p.buttonFill, ContrastInk.On(p.buttonFill), RuntimeTheme.Font(FontRole.Button, fontFrom));
            sheet.retry.onClick.AddListener(() => sheet.Load());
            sheet.retry.gameObject.SetActive(false);

            layer.gameObject.SetActive(false);
            return sheet;
        }

        void Show(string heading, Func<string, bool> alreadyChosen, Action<string> onPicked)
        {
            picked = onPicked; taken = alreadyChosen;
            title.text = string.IsNullOrEmpty(heading) ? "Add allergen" : heading;
            if (search != null) search.SetTextWithoutNotify("");
            float h = layer.rect.height > 0 ? layer.rect.height : 2340f;
            card.sizeDelta = new Vector2(card.sizeDelta.x, Mathf.Round(h * 0.82f));
            card.anchoredPosition = Vector2.zero;
            open = true; shownAt = Time.unscaledTime;
            layer.gameObject.SetActive(true);
            layer.SetAsLastSibling();
            group.alpha = 1f; group.blocksRaycasts = true; group.interactable = true;
            if (items == null) Load(); else Refresh();
            if (search != null) search.ActivateInputField();
        }

        public void Hide()
        {
            if (!open) return;
            open = false; closedFrame = Time.frameCount;
            if (search != null) search.DeactivateInputField();
            layer.gameObject.SetActive(false);
            picked = null; taken = null;
        }

        public void SetCardOffset(float down) { if (card != null) card.anchoredPosition = new Vector2(0f, -down); }

        async void Load()
        {
            if (loading) return;
            loading = true; failed = false;
            retry.gameObject.SetActive(false);
            Clear(); note.text = MsgLoading;
            List<IngredientData> got = null;
            try
            {
                Task<IngredientCacheHolder> task = IngredientRepository.LoadAll();
                Task first = await Task.WhenAny(task, Task.Delay(TimeSpan.FromSeconds(LoadTimeoutSeconds)));
                if (first == task && task.Result != null && task.Result.items != null) got = task.Result.items;
            }
            catch (Exception e) { Debug.LogWarning("[AllergenPicker] ingredient list: " + e.Message); }
            loading = false;
            if (this == null) return;
            if (got == null || got.Count == 0) { failed = true; Clear(); note.text = MsgLoadFailed; retry.gameObject.SetActive(true); return; }
            items = got;
            Refresh();
        }

        void Update()
        {
            if (!open) return;
            if (Input.GetKeyDown(KeyCode.Escape) && !TouchScreenKeyboard.visible) { Hide(); return; }      // Android Back closes the sheet, never more
            if (searchAt > 0f && Time.unscaledTime >= searchAt) { searchAt = -1f; Refresh(); }
        }

        /// <summary>A checked entry of the database: not an unreviewed AI look-up and not a "family only" entry.</summary>
        public static bool Pickable(IngredientData d) => d != null && !string.IsNullOrWhiteSpace(d.name) && !d.IsUnreviewedAi() && !d.generic;

        /// <summary>
        /// The best matches for what was typed: 0 = the name starts with it, 1 = a word of the name starts with it, 2 = the name contains it,
        /// 3 = the INCI / technical name or another name contains it. Ties keep the shorter name first. Pure, so it can be tested.
        /// </summary>
        public static List<KeyValuePair<IngredientData, string>> Search(IList<IngredientData> all, string typed, int max, out int total)
        {
            total = 0;
            var found = new List<(IngredientData d, string via, int rank)>();
            string q = Normal(typed);
            if (q.Length < 2 || all == null) return new List<KeyValuePair<IngredientData, string>>();
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (IngredientData d in all)
            {
                if (!Pickable(d) || !seen.Add(d.name.Trim())) continue;
                string n = Normal(d.name);
                int rank = n.StartsWith(q) ? 0 : (" " + n).Contains(" " + q) ? 1 : n.Contains(q) ? 2 : -1;
                string via = null;
                if (rank < 0)
                {
                    if (!string.IsNullOrWhiteSpace(d.techName) && Normal(d.techName).Contains(q)) { rank = 3; via = d.techName.Trim(); }
                    else if (d.aliases != null)
                        foreach (string a in d.aliases) if (!string.IsNullOrWhiteSpace(a) && Normal(a).Contains(q)) { rank = 3; via = a.Trim(); break; }
                }
                if (rank >= 0) found.Add((d, via, rank));
            }
            total = found.Count;
            found.Sort((a, b) => a.rank != b.rank ? a.rank.CompareTo(b.rank) : a.d.name.Length != b.d.name.Length ? a.d.name.Length.CompareTo(b.d.name.Length) : string.Compare(a.d.name, b.d.name, StringComparison.OrdinalIgnoreCase));
            var result = new List<KeyValuePair<IngredientData, string>>();
            for (int i = 0; i < found.Count && i < max; i++) result.Add(new KeyValuePair<IngredientData, string>(found[i].d, found[i].via));
            return result;
        }

        static string Normal(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            var b = new System.Text.StringBuilder(s.Length);
            bool space = false;
            foreach (char c in s.ToLowerInvariant())
            {
                if (char.IsWhiteSpace(c)) { if (!space && b.Length > 0) b.Append(' '); space = true; }
                else { b.Append(c); space = false; }
            }
            return b.ToString().Trim();
        }

        void Clear()
        {
            foreach (GameObject r in rows) if (r != null) Destroy(r);
            rows.Clear();
        }

        void Refresh()
        {
            if (failed || items == null) return;
            Clear();
            string typed = search != null ? search.text : "";
            if (Normal(typed).Length < 2) { note.text = MsgTypeMore; return; }
            List<KeyValuePair<IngredientData, string>> hits = Search(items, typed, MaxShown, out int total);
            note.text = hits.Count == 0 ? MsgNoMatch : total > hits.Count ? string.Format(MsgMore, hits.Count) : "";
            note.gameObject.SetActive(note.text.Length > 0);
            ThemeProfile.Palette p = RuntimeTheme.Palette;
            TMP_FontAsset font = RuntimeTheme.Font(FontRole.Button, title);
            foreach (KeyValuePair<IngredientData, string> hit in hits)
            {
                string name = hit.Key.name.Trim();
                bool already = taken != null && taken(name);
                string words = hit.Value != null ? name + "  <size=80%><color=#" + ColorUtility.ToHtmlStringRGB(p.secondaryText) + ">also: " + hit.Value + "</color></size>" : name;
                if (already) words += "  <size=80%>(added)</size>";
                Button b = RuntimeUiKit.Pill(list, "Result", words, p.buttonFill, p.accentText, font, true);
                TextMeshProUGUI label = b.GetComponentInChildren<TextMeshProUGUI>();
                label.richText = true; label.fontSize = 36; label.fontStyle = FontStyles.Normal;
                label.alignment = TextAlignmentOptions.MidlineLeft; label.enableWordWrapping = false; label.overflowMode = TextOverflowModes.Ellipsis;
                RuntimeUiKit.Stretch(label.rectTransform, 40, 40, 0, 0);
                b.interactable = !already;
                b.onClick.AddListener(() => { Action<string> then = picked; Hide(); then?.Invoke(name); });
                rows.Add(b.gameObject);
            }
        }

        /// <summary>A swipe down on the card closes the sheet (NAVIGATION_RULES rule 2); a short one springs back.</summary>
        class SwipeDown : MonoBehaviour, IBeginDragHandler, IDragHandler, IEndDragHandler
        {
            public AllergenPicker sheet;
            float startY, down;
            public void OnBeginDrag(PointerEventData e) { startY = e.position.y; down = 0f; }
            public void OnDrag(PointerEventData e) { down = Mathf.Max(0f, startY - e.position.y); if (sheet != null) sheet.SetCardOffset(down); }
            public void OnEndDrag(PointerEventData e)
            {
                if (sheet == null) return;
                if (down > 220f) sheet.Hide();
                sheet.SetCardOffset(0f);
            }
        }
    }
}
