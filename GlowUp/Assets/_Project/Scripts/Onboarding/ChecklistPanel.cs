using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace GlowUp.Onboarding
{
    /// <summary>
    /// Scrollable checklist used for skin conditions (Step 2) and allergens / sensitivities (Step 4).
    /// - The option texts are an Inspector list (edit them without touching code).
    /// - The last row is "Apply All".
    /// - An optional "none of these" row (None Row) can be ticked instead of the options: ticking it
    ///   unticks everything else, and ticking anything else unticks it.
    /// - The user can add an item that is not listed; it is selected and reported through
    ///   <see cref="CustomAdded"/> so it can be sent to the database for future research.
    /// - Rows slide/fade in with a stagger (all timings are Inspector fields).
    /// </summary>
    public class ChecklistPanel : MonoBehaviour
    {
        [Header("Options (editable)")]
        [Tooltip("Only used when the list has no option rows in the Hierarchy. Normally edit the label text of each Option_* row instead.")]
        [SerializeField] private string[] options = { "Option 1", "Option 2", "Option 3", "Option 4", "Option 5", "Option 6", "Option 7" };
        [SerializeField] private string applyAllLabel = "Apply All";

        [Header("References")]
        [SerializeField] private RectTransform listContent;
        [Tooltip("Inactive template: a Toggle with a TextMeshProUGUI label. Cloned for every option.")]
        [SerializeField] private Toggle rowTemplate;
        [Tooltip("Optional: the row that means 'none of these' (for example \"No known allergens\"). It counts as an answer, " +
                 "but it is not one of the options: Selected never contains it. Leave empty for a list without such a row.")]
        [SerializeField] private Toggle noneRow;
        [SerializeField] private TMP_InputField customInput;
        [SerializeField] private Button addButton;
        [SerializeField] private TextMeshProUGUI feedbackText;

        [Header("Behaviour")]
        [SerializeField] private int customMaxLength = 40;
        [SerializeField] private string msgAdded = "Added. We'll review it so our AI can learn about it.";
        [SerializeField] private string msgDuplicate = "That one is already in the list.";
        [SerializeField] private string msgEmpty = "Type a name first.";

        [Header("Animation")]
        [SerializeField] private float rowStaggerSeconds = 0.05f;
        [SerializeField] private float rowFadeSeconds = 0.25f;

        readonly List<Toggle> rows = new List<Toggle>();
        readonly Dictionary<Toggle, string> labels = new Dictionary<Toggle, string>();
        readonly HashSet<Toggle> kept = new HashSet<Toggle>();     // rows the user added or that came from a saved answer: never taken away by ApplyOptions
        Toggle applyAll;
        bool suppress;
        bool built;

        public event Action Changed;
        public event Action<string> CustomAdded;

        /// <summary>The ticked options (never "Apply All", never the None row).</summary>
        public List<string> Selected => labels.Where(kv => IsOption(kv.Key) && kv.Key.isOn).Select(kv => kv.Value).ToList();

        /// <summary>True while the "none of these" row is ticked.</summary>
        public bool NoneSelected => noneRow != null && noneRow.isOn;

        /// <summary>True when the user has given an answer: at least one option, or the None row.</summary>
        public bool HasAnswer => NoneSelected || Selected.Count > 0;

        /// <summary>A row that stands for a real option (not "Apply All", not the None row).</summary>
        bool IsOption(Toggle t) => t != applyAll && t != noneRow;

        void Awake()
        {
            if (rowTemplate != null) rowTemplate.gameObject.SetActive(false);
            if (customInput != null) customInput.characterLimit = customMaxLength;
            if (addButton != null) addButton.onClick.AddListener(AddCustom);
            if (feedbackText != null) feedbackText.text = "";
        }

        void Start() { Build(); }

        void Build()
        {
            if (built) return;
            built = true;

            // Rows that already exist in the scene (created by the scene builder) are adopted, so every
            // option is a real object you can select and edit in the Hierarchy. Only when there are none
            // are rows generated from the Options list.
            var existing = new List<Toggle>();
            foreach (Transform child in listContent)
            {
                var t = child.GetComponent<Toggle>();
                if (t != null && t != rowTemplate && child.gameObject.activeSelf) existing.Add(t);
            }
            if (existing.Count > 0)
            {
                for (int i = 0; i < existing.Count; i++)
                {
                    var t = existing[i];
                    var label = t.GetComponentInChildren<TextMeshProUGUI>(true);
                    string text = label != null ? label.text : t.gameObject.name;
                    t.SetIsOnWithoutNotify(false);
                    t.onValueChanged.RemoveAllListeners();
                    t.onValueChanged.AddListener(on => OnRowChanged(t, on));
                    rows.Add(t); labels[t] = text;
                    if (t != noneRow && string.Equals(text, applyAllLabel, StringComparison.OrdinalIgnoreCase)) applyAll = t;
                    StartCoroutine(FadeIn(t.gameObject, i * rowStaggerSeconds));
                }
                if (applyAll == null)
                    for (int i = existing.Count - 1; i >= 0; i--) if (existing[i] != noneRow) { applyAll = existing[i]; break; }
            }
            else
            {
                for (int i = 0; i < options.Length; i++) AddRow(options[i], false, i);
                applyAll = AddRow(applyAllLabel, false, options.Length);
            }
            if (applyAll != null)
            {
                applyAll.onValueChanged.RemoveAllListeners();
                applyAll.onValueChanged.AddListener(OnApplyAll);
            }
        }

        /// <summary>Ticks the given options (adding a row for any that is not listed) and unticks the rest, the None row included.</summary>
        public void SetSelected(IEnumerable<string> values)
        {
            Build();
            var set = new HashSet<string>(values ?? new string[0], StringComparer.OrdinalIgnoreCase);
            suppress = true;
            foreach (var v in set)
                if (!labels.Values.Contains(v, StringComparer.OrdinalIgnoreCase))
                {
                    Toggle added = AddRow(v, true, rows.Count, animate: false);
                    kept.Add(added);
                    if (picking) Decorate(added);          // a saved item (also an old typed one such as "Hotdog") can be edited or removed
                }
            foreach (var kv in labels) if (IsOption(kv.Key)) kv.Key.SetIsOnWithoutNotify(set.Contains(kv.Value));
            if (noneRow != null) noneRow.SetIsOnWithoutNotify(false);
            suppress = false;
            SyncApplyAll();
        }

        /// <summary>
        /// Makes the option rows match the admin website's list: an option that is not on it any more disappears (unless the user
        /// ticked it, or added it themselves), and a new one gets a row before "Apply All". Does nothing for an empty list.
        /// </summary>
        public void ApplyOptions(IList<string> wanted)
        {
            if (wanted == null || wanted.Count == 0) return;
            Build();
            var want = new HashSet<string>(wanted, StringComparer.OrdinalIgnoreCase);
            foreach (var row in rows.Where(r => IsOption(r) && !kept.Contains(r) && !r.isOn && !want.Contains(labels[r])).ToList())
            {
                rows.Remove(row); labels.Remove(row);
                Destroy(row.gameObject);
            }
            int index = rows.Count;
            foreach (string text in wanted)
                if (!string.IsNullOrWhiteSpace(text) && !labels.Values.Contains(text, StringComparer.OrdinalIgnoreCase)) AddRow(text, false, index++);
            SyncApplyAll();
        }

        /// <summary>Ticks the "none of these" row and unticks every option.</summary>
        public void SelectNone()
        {
            Build();
            if (noneRow == null) return;
            suppress = true;
            foreach (var kv in labels) if (kv.Key != noneRow) kv.Key.SetIsOnWithoutNotify(false);
            noneRow.SetIsOnWithoutNotify(true);
            suppress = false;
        }

        Toggle AddRow(string text, bool isOn, int index, bool animate = true)
        {
            var t = Instantiate(rowTemplate, listContent);
            t.gameObject.name = "Option_" + text;
            t.gameObject.SetActive(true);
            var label = t.GetComponentInChildren<TextMeshProUGUI>(true);
            if (label != null) label.text = text;
            t.SetIsOnWithoutNotify(isOn);
            t.onValueChanged.AddListener(on => OnRowChanged(t, on));
            rows.Add(t); labels[t] = text;
            if (applyAll != null) t.transform.SetSiblingIndex(applyAll.transform.GetSiblingIndex());   // keep Apply All last
            if (animate) StartCoroutine(FadeIn(t.gameObject, index * rowStaggerSeconds));
            return t;
        }

        IEnumerator FadeIn(GameObject row, float delay)
        {
            if (!row.TryGetComponent<CanvasGroup>(out var cg)) cg = row.AddComponent<CanvasGroup>();
            cg.alpha = 0;
            yield return new WaitForSecondsRealtime(delay);
            float e = 0;
            while (e < rowFadeSeconds)
            {
                e += Time.unscaledDeltaTime;
                cg.alpha = Mathf.SmoothStep(0, 1, e / Mathf.Max(0.01f, rowFadeSeconds));
                yield return null;
            }
            cg.alpha = 1;
        }

        void OnRowChanged(Toggle row, bool on)
        {
            if (suppress) return;
            if (on && noneRow != null)
            {
                suppress = true;
                if (row == noneRow) { foreach (var kv in labels) if (kv.Key != noneRow) kv.Key.SetIsOnWithoutNotify(false); }   // "none" replaces every option
                else noneRow.SetIsOnWithoutNotify(false);                                                                       // an option replaces "none"
                suppress = false;
            }
            SyncApplyAll();
            Changed?.Invoke();
        }

        void OnApplyAll(bool on)
        {
            if (suppress) return;
            suppress = true;
            foreach (var kv in labels) if (IsOption(kv.Key)) kv.Key.SetIsOnWithoutNotify(on);
            if (on && noneRow != null) noneRow.SetIsOnWithoutNotify(false);
            suppress = false;
            Changed?.Invoke();
        }

        void SyncApplyAll()
        {
            if (applyAll == null) return;
            var optionRows = labels.Keys.Where(IsOption).ToList();
            applyAll.SetIsOnWithoutNotify(optionRows.Count > 0 && optionRows.All(t => t.isOn));
        }

        void AddCustom()
        {
            string text = customInput != null ? customInput.text.Trim() : "";
            if (text.Length == 0) { Say(msgEmpty); return; }
            if (labels.Values.Contains(text, StringComparer.OrdinalIgnoreCase)) { Say(msgDuplicate); return; }
            suppress = true;
            var t = AddRow(text, true, rows.Count);
            kept.Add(t);
            if (noneRow != null) noneRow.SetIsOnWithoutNotify(false);          // an added item replaces "none"
            suppress = false;
            customInput.text = "";
            Say(msgAdded);
            SyncApplyAll();
            CustomAdded?.Invoke(text);
            Changed?.Invoke();
        }

        void Say(string m) { if (feedbackText != null) feedbackText.text = m; }

        // ---------------------------------------------------------------------------------------
        //  2 Dec 2026 (owner, Step 4 only): items come from a picker of the ingredient database instead of a text box.
        //  Step 2 does not call any of this, so its typed "Not listed? Add it here" stays as it was.
        // ---------------------------------------------------------------------------------------
        bool picking;
        Action<string> openPicker;          // null = add a new item; a label = replace that item
        [SerializeField] private string msgPickedDuplicate = "That one is already in your list.";

        /// <summary>The user took an item off their list (the Remove X of an added item).</summary>
        public event Action<string> CustomRemoved;

        /// <summary>The scene's text box (the picker copies its look for its search field).</summary>
        public TMP_InputField CustomInput => customInput;

        /// <summary>
        /// Switches the list to picking: the text box goes, the Add button fills its row and opens <paramref name="open"/> instead, and every
        /// added item (also one saved before, such as a word typed in an older version) gets Edit and Remove buttons.
        /// </summary>
        public void UsePicker(Action<string> open, string addWords)
        {
            picking = true; openPicker = open;
            if (addButton != null)
            {
                addButton.onClick.RemoveAllListeners();
                addButton.onClick.AddListener(() => openPicker?.Invoke(null));
                var words = addButton.GetComponentInChildren<TextMeshProUGUI>(true);
                if (words != null) { words.text = addWords; words.enableWordWrapping = false; }
                // the button takes the whole row of the text box (from the box's left edge to its own right edge)
                if (customInput != null && addButton.transform is RectTransform art && customInput.transform is RectTransform irt
                    && Mathf.Approximately(art.anchorMin.x, 1f) && Mathf.Approximately(art.anchorMax.x, 1f))
                {
                    float left = irt.offsetMin.x, right = art.anchoredPosition.x, bottom = art.anchoredPosition.y, height = art.sizeDelta.y;
                    art.anchorMin = new Vector2(0f, art.anchorMin.y); art.anchorMax = new Vector2(1f, art.anchorMax.y); art.pivot = new Vector2(0.5f, 0f);
                    art.offsetMin = new Vector2(left, bottom); art.offsetMax = new Vector2(right, bottom + height);
                }
            }
            if (customInput != null) customInput.gameObject.SetActive(false);
            foreach (Toggle t in kept) Decorate(t);
        }

        /// <summary>True when the list already has this item (any row, ticked or not).</summary>
        public bool Has(string text) => !string.IsNullOrWhiteSpace(text) && labels.Values.Contains(text.Trim(), StringComparer.OrdinalIgnoreCase);

        /// <summary>
        /// Adds a picked item, ticked (it replaces "No known allergens"). One that is already listed is ticked instead of added twice.
        /// With <paramref name="replacing"/>, that added item becomes the picked one (Edit).
        /// </summary>
        public void AddPicked(string text, string replacing = null)
        {
            Build();
            text = (text ?? "").Trim();
            if (text.Length == 0) return;
            Toggle old = replacing != null ? kept.FirstOrDefault(t => labels.TryGetValue(t, out string l) && string.Equals(l, replacing, StringComparison.OrdinalIgnoreCase)) : null;
            Toggle existing = labels.FirstOrDefault(kv => string.Equals(kv.Value, text, StringComparison.OrdinalIgnoreCase)).Key;
            suppress = true;
            if (existing != null && existing != old)
            {
                existing.SetIsOnWithoutNotify(true);
                if (old != null) RemoveRow(old);
                Say(msgPickedDuplicate);
            }
            else if (old != null)
            {
                string was = labels[old];
                labels[old] = text; old.gameObject.name = "Option_" + text;
                var label = LabelOf(old); if (label != null) label.text = text;
                old.SetIsOnWithoutNotify(true);
                CustomRemoved?.Invoke(was);
                Say("");
            }
            else
            {
                Toggle t = AddRow(text, true, rows.Count);
                kept.Add(t);
                if (picking) Decorate(t);
                Say("");
            }
            if (noneRow != null) noneRow.SetIsOnWithoutNotify(false);          // an added item replaces "none"
            suppress = false;
            SyncApplyAll();
            Changed?.Invoke();
        }

        void RemoveRow(Toggle t)
        {
            if (t == null || !labels.TryGetValue(t, out string text)) return;
            rows.Remove(t); labels.Remove(t); kept.Remove(t);
            Destroy(t.gameObject);
            CustomRemoved?.Invoke(text);
        }

        /// <summary>Takes an added item off the list (only from the user's list: the ingredient database is not touched).</summary>
        public void RemoveCustom(string text)
        {
            Toggle t = kept.FirstOrDefault(k => labels.TryGetValue(k, out string l) && string.Equals(l, text, StringComparison.OrdinalIgnoreCase));
            if (t == null) return;
            RemoveRow(t);
            SyncApplyAll();
            Changed?.Invoke();
        }

        static TextMeshProUGUI LabelOf(Toggle t) => t.GetComponentsInChildren<TextMeshProUGUI>(true).FirstOrDefault(l => l.transform.parent == null || l.transform.parent.name != "RowActions");

        /// <summary>The Edit and Remove (X) buttons at the right of an added item. The label leaves room for them.</summary>
        void Decorate(Toggle t)
        {
            if (t == null || t.transform.Find("RowActions") != null) return;
            var label = LabelOf(t);
            var rowRt = (RectTransform)t.transform;
            float size = Mathf.Clamp(rowRt.rect.height > 1f ? rowRt.rect.height - 16f : 96f, 88f, 120f);
            var actions = new GameObject("RowActions", typeof(RectTransform)).GetComponent<RectTransform>();
            actions.SetParent(t.transform, false);
            actions.anchorMin = new Vector2(1f, 0.5f); actions.anchorMax = new Vector2(1f, 0.5f); actions.pivot = new Vector2(1f, 0.5f);
            actions.sizeDelta = new Vector2(size * 2f + 12f, size); actions.anchoredPosition = new Vector2(-12f, 0f);
            var lay = actions.gameObject.AddComponent<HorizontalLayoutGroup>();
            lay.spacing = 12; lay.childControlWidth = lay.childControlHeight = true; lay.childForceExpandWidth = lay.childForceExpandHeight = true;
            Color ink = label != null ? label.color : Color.black;
            SmallButton(actions, "EditButton", "Edit", 28, ink, label, () => { if (labels.TryGetValue(t, out string l)) openPicker?.Invoke(l); });
            SmallButton(actions, "RemoveButton", "×", 56, ink, label, () => { if (labels.TryGetValue(t, out string l)) RemoveCustom(l); });
            if (label != null && label.rectTransform.anchorMax.x > 0.99f)
                label.rectTransform.offsetMax = new Vector2(label.rectTransform.offsetMax.x - (size * 2f + 24f), label.rectTransform.offsetMax.y);
            if (label != null) { label.enableWordWrapping = false; label.overflowMode = TextOverflowModes.Ellipsis; }
        }

        static void SmallButton(Transform parent, string name, string words, float fontSize, Color ink, TextMeshProUGUI fontFrom, Action run)
        {
            var go = new GameObject(name, typeof(RectTransform), typeof(Image), typeof(Button));
            go.transform.SetParent(parent, false);
            var back = go.GetComponent<Image>();
            back.color = new Color(ink.r, ink.g, ink.b, 0.08f);
            var b = go.GetComponent<Button>();
            b.targetGraphic = back;
            b.onClick.AddListener(() => run());
            var text = new GameObject("Label", typeof(RectTransform), typeof(TextMeshProUGUI)).GetComponent<TextMeshProUGUI>();
            text.transform.SetParent(go.transform, false);
            var rt = text.rectTransform; rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one; rt.offsetMin = rt.offsetMax = Vector2.zero;
            if (fontFrom != null) text.font = fontFrom.font;
            text.text = words; text.fontSize = fontSize; text.color = ink; text.alignment = TextAlignmentOptions.Center;
            text.enableWordWrapping = false; text.raycastTarget = false;
        }
    }
}
