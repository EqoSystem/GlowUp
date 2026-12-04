using System;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace GlowUp.Scan
{
    /// <summary>
    /// AUTO BRIGHTNESS of the back camera's picture (its exposure), 4 Dec 2026, for the Send for Review camera.
    ///
    ///  - The button switches the camera's automatic exposure on and off. On (the usual): the camera sets the brightness by
    ///    itself. Off: the camera HOLDS the brightness it has at that moment (Android's exposure lock), so a shiny label or a
    ///    bright lamp does not make the picture jump darker and lighter again.
    ///  - A tap on the picture (the focus tap of CameraFeedController) also makes the camera measure the light on that spot,
    ///    while the automatic exposure is on, so the tapped text is neither too dark nor washed out.
    ///  - It works on the real camera through Assets/Plugins/Android/GlowUpTorch.java (the same open camera request the
    ///    flashlight uses). The button is hidden while the camera is off, in the Editor, and on a camera that cannot hold its
    ///    exposure. A phone that measures the light on the whole picture only still gets the button; the tap then only focuses.
    ///  - The choice is kept while the screen is open and put back each time the camera starts again.
    /// Every wording and colour is an Inspector field.
    /// </summary>
    public class CameraExposureControl : MonoBehaviour
    {
        [Header("References")]
        [SerializeField] private CameraFeedController cameraFeed;
        [SerializeField] private Button button;
        [SerializeField] private Image icon;
        [Tooltip("The round background of the button. Optional.")]
        [SerializeField] private Graphic background;
        [SerializeField] private Color backgroundWhenAuto = new Color32(226, 184, 96, 235);
        [SerializeField] private Color backgroundWhenHeld = new Color(0f, 0f, 0f, 0.5f);
        [Range(0f, 1f)] [SerializeField] private float iconAlphaWhenHeld = 0.6f;
        [Tooltip("The short line that says what happened (hidden until then)")]
        [SerializeField] private CanvasGroup note;
        [SerializeField] private TextMeshProUGUI noteText;

        [Header("Wording")]
        [SerializeField] private string autoNote = "Auto brightness on";
        [SerializeField] private string heldNote = "Auto brightness off: the brightness is held";
        [SerializeField] private string refusedNote = "This camera cannot change its brightness setting";
        [SerializeField] private float noteSeconds = 2.4f;
        [SerializeField] private float noteFadeSeconds = 0.35f;

        /// <summary>True while the camera sets its brightness by itself.</summary>
        public bool Auto { get; private set; } = true;

        bool supported, asked;
        float noteFor = -1f;

        void Awake()
        {
            if (button != null) button.onClick.AddListener(Toggle);
            if (cameraFeed != null)
            {
                cameraFeed.Started += OnStarted;
                cameraFeed.Stopped += OnStopped;
                cameraFeed.FocusTapped += OnTapped;
            }
            if (note != null) { note.alpha = 0f; note.gameObject.SetActive(false); }
            Paint();
        }

        void OnDestroy()
        {
            if (cameraFeed == null) return;
            cameraFeed.Started -= OnStarted;
            cameraFeed.Stopped -= OnStopped;
            cameraFeed.FocusTapped -= OnTapped;
        }

        void OnStarted(bool ok, string why)
        {
            asked = false; supported = false;
            if (ok)
            {
                supported = Call("exposureSupport").Length == 0;
                asked = true;
                if (supported && !Auto && Call("setAutoExposure", false).Length > 0) Auto = true;     // the camera came back: hold again
            }
            Paint();
        }

        void OnStopped() { asked = false; supported = false; Paint(); }

        void Toggle()
        {
            if (!supported) { Say(refusedNote); return; }
            bool wanted = !Auto;
            string problem = Call("setAutoExposure", wanted);
            if (problem.Length > 0) { Say(refusedNote); return; }
            Auto = wanted;
            Say(Auto ? autoNote : heldNote);
            Paint();
        }

        void OnTapped(Vector2 cameraPoint)
        {
            if (!supported || !Auto) return;            // held: the brightness stays as the user wanted it
            Call("meterAt", cameraPoint.x, cameraPoint.y);
        }

        void Update()
        {
            if (noteFor < 0f || note == null) return;
            noteFor += Time.unscaledDeltaTime;
            float left = noteSeconds - noteFor;
            note.alpha = left <= 0f ? 0f : Mathf.Clamp01(left / Mathf.Max(0.01f, noteFadeSeconds));
            if (left <= 0f) { noteFor = -1f; note.gameObject.SetActive(false); }
        }

        void Say(string message)
        {
            if (note == null || noteText == null || string.IsNullOrEmpty(message)) return;
            noteText.text = message;
            note.gameObject.SetActive(true);
            note.alpha = 1f;
            noteFor = 0f;
        }

        void Paint()
        {
            bool shown = asked && supported && cameraFeed != null && cameraFeed.IsPlaying;
            if (button != null) button.gameObject.SetActive(shown);
            if (icon != null) { Color c = icon.color; c.a = Auto ? 1f : iconAlphaWhenHeld; icon.color = c; }
            if (background != null) background.color = Auto ? backgroundWhenAuto : backgroundWhenHeld;
            if (!shown && note != null && noteFor >= 0f) { noteFor = -1f; note.alpha = 0f; note.gameObject.SetActive(false); }
        }

        // ---- the Java half (GlowUpTorch.java): "" = done, otherwise the reason ----
        static string Call(string method, params object[] args)
        {
#if UNITY_ANDROID && !UNITY_EDITOR
            try
            {
                using (var player = new AndroidJavaClass("com.unity3d.player.UnityPlayer"))
                using (AndroidJavaObject activity = player.GetStatic<AndroidJavaObject>("currentActivity"))
                using (var torch = new AndroidJavaClass("com.glowup.ocr.GlowUpTorch"))
                {
                    var all = new object[args.Length + 1];
                    all[0] = activity;
                    Array.Copy(args, 0, all, 1, args.Length);
                    return torch.CallStatic<string>(method, all) ?? "";
                }
            }
            catch (Exception e) { return e.Message ?? "failed"; }
#else
            return "Not on a phone.";
#endif
        }
    }
}
