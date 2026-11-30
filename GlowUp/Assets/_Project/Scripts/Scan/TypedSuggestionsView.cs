using System;
using System.Collections.Generic;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace GlowUp.Scan
{
    /// <summary>
    /// QA 30 Nov 2026 (owner): PRODUCT SUGGESTIONS WHILE TYPING in "Type it in". Under the Product name box, a short list of the
    /// catalogue's products whose name fits what is typed so far (ScanShortlist.Typed: part of a name, a typo, the brand typed in
    /// the same box). Tapping one fills the name (and the scan screen fills the brand and the kind). Only products of the
    /// catalogue are offered, never a guess.
    ///
    /// The list is looked up a moment after the last key (waitSeconds), so a large catalogue does not slow the typing down. It
    /// closes when a product is picked, when fewer than minLetters are typed, and shortly after the box loses the focus (later
    /// than a tap on a row, so the tap still counts).
    /// </summary>
    public class TypedSuggestionsView : MonoBehaviour
    {
        [SerializeField] private TMP_InputField input;
        [Tooltip("The list's box: it grows with the number of products shown, from its top edge")]
        [SerializeField] private RectTransform listPanel;
        [SerializeField] private Button[] rows = new Button[4];
        [SerializeField] private TextMeshProUGUI[] rowNames = new TextMeshProUGUI[4];
        [SerializeField] private TextMeshProUGUI[] rowDetails = new TextMeshProUGUI[4];
        [SerializeField] private float rowHeight = 92f;
        [SerializeField] private float padding = 8f;
        [SerializeField] private float waitSeconds = 0.2f;
        [SerializeField] private int minLetters = 2;
        [Tooltip("After the box loses the focus, the list stays this long (a tap on a row lands first)")]
        [SerializeField] private float closeAfterSeconds = 0.35f;

        /// <summary>What to offer for the typed text (set by the scan screen).</summary>
        public Func<string, List<ScanShortlist.Entry>> Search;
        /// <summary>A suggestion was tapped.</summary>
        public event Action<ScanShortlist.Entry> Picked;

        readonly List<ScanShortlist.Entry> shown = new List<ScanShortlist.Entry>();
        float searchAt = -1f, closeAt = -1f;
        bool quiet;

        void Awake()
        {
            for (int i = 0; i < rows.Length; i++)
            {
                int at = i;
                if (rows[i] != null) rows[i].onClick.AddListener(() => Pick(at));
                if (i < rowNames.Length && rowNames[i] != null) rowNames[i].richText = false;
                if (i < rowDetails.Length && rowDetails[i] != null) rowDetails[i].richText = false;
            }
            if (input != null)
            {
                input.onValueChanged.AddListener(_ => { if (!quiet) { searchAt = Time.unscaledTime + waitSeconds; closeAt = -1f; } });
                input.onSelect.AddListener(_ => closeAt = -1f);
                input.onDeselect.AddListener(_ => closeAt = Time.unscaledTime + closeAfterSeconds);
            }
            Hide();
        }

        void OnDisable() { searchAt = closeAt = -1f; Hide(); }

        void Update()
        {
            float now = Time.unscaledTime;
            if (searchAt >= 0f && now >= searchAt) { searchAt = -1f; Refresh(); }
            // a finger still on the screen may be on its way to a row: wait for it to lift
            if (closeAt >= 0f && now >= closeAt && !Pressed() && (input == null || !input.isFocused)) { closeAt = -1f; Hide(); }
        }

        static bool Pressed() => Input.touchCount > 0 || Input.GetMouseButton(0);

        void Refresh()
        {
            string typed = input != null ? input.text.Trim() : "";
            if (typed.Length < minLetters || Search == null) { Hide(); return; }
            List<ScanShortlist.Entry> found;
            try { found = Search(typed) ?? new List<ScanShortlist.Entry>(); }
            catch (Exception) { found = new List<ScanShortlist.Entry>(); }
            Show(found);
        }

        void Show(List<ScanShortlist.Entry> found)
        {
            shown.Clear();
            foreach (ScanShortlist.Entry entry in found)
                if (entry != null && entry.product != null && shown.Count < rows.Length) shown.Add(entry);
            // the only suggestion is exactly what is typed already: nothing to offer
            if (shown.Count == 1 && input != null && string.Equals(shown[0].productName, input.text.Trim(), StringComparison.OrdinalIgnoreCase)) shown.Clear();
            if (shown.Count == 0) { Hide(); return; }
            for (int i = 0; i < rows.Length; i++)
            {
                bool on = i < shown.Count;
                if (rows[i] != null) rows[i].gameObject.SetActive(on);
                if (!on) continue;
                ScanShortlist.Entry e = shown[i];
                if (i < rowNames.Length && rowNames[i] != null) rowNames[i].text = e.productName;
                string detail = e.brandName + (e.brandName.Length > 0 && e.cosmeticType.Length > 0 ? " · " : "") + e.cosmeticType;
                if (i < rowDetails.Length && rowDetails[i] != null) rowDetails[i].text = detail;
            }
            if (listPanel != null)
            {
                listPanel.SetSizeWithCurrentAnchors(RectTransform.Axis.Vertical, padding * 2f + shown.Count * rowHeight);
                listPanel.gameObject.SetActive(true);
                listPanel.SetAsLastSibling();                    // over the Brand and Cosmetic type lists under it
            }
        }

        public void Hide()
        {
            shown.Clear();
            if (listPanel != null) listPanel.gameObject.SetActive(false);
        }

        void Pick(int at)
        {
            if (at < 0 || at >= shown.Count) return;
            ScanShortlist.Entry entry = shown[at];
            closeAt = searchAt = -1f;
            Hide();
            if (input != null) { quiet = true; input.text = entry.productName; quiet = false; }
            Picked?.Invoke(entry);
        }
    }
}
