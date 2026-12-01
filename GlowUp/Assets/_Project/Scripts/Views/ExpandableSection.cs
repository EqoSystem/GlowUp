using System;
using System.Collections;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace GlowUp.Views
{
    /// <summary>
    /// A long text (or any block) kept behind a button. Closed, only the button shows; a tap opens the block under it
    /// and the words on the button change; another tap closes it again. The result screen uses it for "Why this
    /// result?" and for the details of the FDA Philippines check, so the screen stays short until the user asks for more.
    ///
    /// The block is switched OFF in the Hierarchy while it is closed: tick it active to see and restyle it.
    /// </summary>
    public class ExpandableSection : MonoBehaviour
    {
        [Tooltip("The button that opens and closes the block")]
        [SerializeField] private Button toggleButton;
        [Tooltip("The words on the button. Optional: leave empty for a button whose words do not change.")]
        [SerializeField] private TextMeshProUGUI toggleLabel;
        [Tooltip("A small arrow that turns when the block opens. Optional.")]
        [SerializeField] private RectTransform arrow;
        [Tooltip("What is shown and hidden")]
        [SerializeField] private GameObject body;

        [Header("Wording")]
        [SerializeField] private string closedLabel = "Read more";
        [SerializeField] private string openLabel = "Show less";

        [Header("Behaviour")]
        [Tooltip("On = the block is open when the screen opens")]
        [SerializeField] private bool startsOpen = false;
        [Tooltip("The arrow's turn in degrees while closed, and while open")]
        [SerializeField] private float arrowClosedAngle = 0f;
        [SerializeField] private float arrowOpenAngle = 180f;
        [Tooltip("How long opening and closing takes, in seconds. 0 = at once. The block needs a RectMask2D so its text is cut while it moves.")]
        [SerializeField] private float animateSeconds = 0f;

        public bool IsOpen { get; private set; }
        /// <summary>Raised after the block was opened (true) or closed (false).</summary>
        public event Action<bool> Changed;

        void Awake()
        {
            if (toggleButton != null) toggleButton.onClick.AddListener(() => SetOpen(!IsOpen));
            IsOpen = startsOpen;
            Apply();
        }

        public void SetOpen(bool open) => SetOpen(open, false);

        /// <summary>Opens or closes the block; <paramref name="instant"/> skips the animation (the ingredient list closes the card above the one tapped at once).</summary>
        public void SetOpen(bool open, bool instant)
        {
            if (IsOpen == open) return;
            IsOpen = open;
            if (!instant && animateSeconds > 0f && body != null && gameObject.activeInHierarchy)
            {
                if (running != null) StopCoroutine(running);
                running = StartCoroutine(Slide(open));
            }
            else { StopSlide(); Apply(); }
            Changed?.Invoke(open);
        }

        /// <summary>The block's height while it is open (0 when closed).</summary>
        public float OpenHeight => body != null && body.activeSelf ? ((RectTransform)body.transform).rect.height : 0f;

        Coroutine running;
        LayoutElement sizer;
        LayoutGroup frozen;

        void StopSlide()
        {
            if (running != null) { StopCoroutine(running); running = null; }
            if (sizer != null) { sizer.minHeight = sizer.preferredHeight = -1f; sizer.enabled = false; }
            if (frozen != null) { frozen.enabled = true; frozen = null; }
        }

        /// <summary>
        /// The block's height moves between its height now and its full height (or 0); the screen around it follows on every frame.
        /// 2 Dec 2026 (owner: the ingredient details glitched): the full height is measured once with the texts brought up to date, and
        /// while the height moves the block's own layout is FROZEN at that full size, so the lines keep their places and the bottom is
        /// simply cut by the RectMask2D. Before, the block's layout squeezed every line into the shrinking height on each frame (the
        /// lines overlapped, then jumped at the end). A tap during the move carries on from where the block is.
        /// </summary>
        IEnumerator Slide(bool open)
        {
            if (toggleLabel != null) toggleLabel.text = open ? openLabel : closedLabel;
            var rect = (RectTransform)body.transform;
            RectTransform root = LayoutRoot();
            if (sizer == null && !body.TryGetComponent(out sizer)) sizer = body.AddComponent<LayoutElement>();
            float from = body.activeSelf ? rect.rect.height : 0f;
            // its full height: measured with the block free and its layout on, in the width it really has (texts updated first)
            if (frozen != null) { frozen.enabled = true; frozen = null; }
            sizer.enabled = false;
            body.SetActive(true);
            Canvas.ForceUpdateCanvases();
            LayoutRebuilder.ForceRebuildLayoutImmediate(root);
            float full = Mathf.Max(LayoutUtility.GetPreferredHeight(rect), rect.rect.height);
            // the lines stay where the full layout put them while the height moves
            if (body.TryGetComponent(out LayoutGroup inner)) { inner.enabled = false; frozen = inner; }
            sizer.enabled = true;
            sizer.minHeight = sizer.preferredHeight = from;
            float to = open ? full : 0f;
            float fromAngle = arrow != null ? arrow.localEulerAngles.z : 0f, toAngle = open ? arrowOpenAngle : arrowClosedAngle;
            for (float t = 0f; t < 1f; t += Time.unscaledDeltaTime / animateSeconds)
            {
                float eased = 1f - (1f - t) * (1f - t);                       // ease-out, no bounce
                sizer.minHeight = sizer.preferredHeight = Mathf.Lerp(from, to, eased);
                if (arrow != null) arrow.localEulerAngles = new Vector3(0f, 0f, Mathf.LerpAngle(fromAngle, toAngle, eased));
                LayoutRebuilder.ForceRebuildLayoutImmediate(root);          // the card and the list under it move in the same frame
                yield return null;
            }
            running = null;
            StopSlide();
            Apply();
            LayoutRebuilder.ForceRebuildLayoutImmediate(root);
        }

        /// <summary>The list this block sits in (the scroll view's content), so everything under it moves together; else the block's own parent.</summary>
        RectTransform LayoutRoot()
        {
            ScrollRect scroll = GetComponentInParent<ScrollRect>();
            if (scroll != null && scroll.content != null && transform.IsChildOf(scroll.content)) return scroll.content;
            return transform as RectTransform;
        }

        void OnDisable() { if (running != null) { StopSlide(); Apply(); } }

        void Apply()
        {
            if (body != null && body.activeSelf != IsOpen) body.SetActive(IsOpen);
            if (toggleLabel != null) toggleLabel.text = IsOpen ? openLabel : closedLabel;
            if (arrow != null) arrow.localEulerAngles = new Vector3(0f, 0f, IsOpen ? arrowOpenAngle : arrowClosedAngle);
            // the screen around it makes room (or closes the gap) at once
            if (transform is RectTransform rect) LayoutRebuilder.MarkLayoutForRebuild(rect);
        }
    }
}
