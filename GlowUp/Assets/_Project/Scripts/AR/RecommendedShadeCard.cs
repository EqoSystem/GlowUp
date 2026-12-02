using System;
using System.Collections;
using System.Collections.Generic;
using GlowUp.Scan;
using TMPro;
using UnityEngine;
using UnityEngine.Networking;
using UnityEngine.UI;

namespace GlowUp.AR
{
    /// <summary>
    /// One card of "Recommended for you" in AR Try-On (owner QA #6, 1 Dec 2026): the product's picture (or its shade when the
    /// database has no picture), brand, product name, the shade's colour and code/name, why it is shown, and Try On.
    /// The picture is downloaded from the product's imageUrl and kept in memory for this visit only (nothing is saved).
    /// </summary>
    public class RecommendedShadeCard : MonoBehaviour
    {
        [SerializeField] private RawImage picture;
        [Tooltip("Shown in the picture's place, in the shade's colour, while there is no picture")]
        [SerializeField] private Image pictureFallback;
        [SerializeField] private TextMeshProUGUI brandText;
        [SerializeField] private TextMeshProUGUI productText;
        [SerializeField] private Image shadeSwatch;
        [SerializeField] private TextMeshProUGUI shadeText;
        [SerializeField] private TextMeshProUGUI reasonText;
        [SerializeField] private Button tryOnButton;
        [Tooltip("The outline shown while this card's shade is on the face")]
        [SerializeField] private GameObject selectedOutline;
        [SerializeField] private string noShadeLabel = "Shade";

        public ShadeRecommender.Pick Pick { get; private set; }
        public event Action<RecommendedShadeCard> TryOnClicked;

        void Awake() { if (tryOnButton != null) tryOnButton.onClick.AddListener(() => TryOnClicked?.Invoke(this)); }

        public void Bind(ShadeRecommender.Pick pick)
        {
            Pick = pick;
            Color shade = ShadeAdvisor.Parse(pick.shadeHex, Color.gray);
            if (brandText != null) brandText.text = pick.product.brandName ?? "";
            if (productText != null) productText.text = pick.product.name ?? "";
            if (shadeSwatch != null) shadeSwatch.color = shade;
            if (shadeText != null) shadeText.text = string.IsNullOrEmpty(pick.shadeLabel) ? noShadeLabel + " " + pick.shadeHex : pick.shadeLabel;
            if (reasonText != null) reasonText.text = pick.reason ?? "";
            if (pictureFallback != null) { pictureFallback.color = shade; pictureFallback.gameObject.SetActive(true); }
            if (picture != null) { picture.texture = null; picture.gameObject.SetActive(false); }
            SetSelected(false);
            string url = pick.product.imageUrl;
            pendingPicture = picture != null && !string.IsNullOrWhiteSpace(url) && url.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ? url.Trim() : null;
            LoadPictureIfShown();
        }

        // 2 Dec 2026 (seen on a phone): the cards are made while the "Recommended for you" tab is still hidden, and a hidden object cannot
        // start a download ("Coroutine couldn't be started ... inactive"), so the product photos never came. The photo now waits until
        // the card is shown.
        string pendingPicture;
        void OnEnable() { LoadPictureIfShown(); }
        void LoadPictureIfShown()
        {
            if (pendingPicture == null || !isActiveAndEnabled) return;
            string url = pendingPicture;
            pendingPicture = null;
            StartCoroutine(Pictures.Load(url, ShowPicture));
        }

        void ShowPicture(Texture2D texture)
        {
            if (this == null || texture == null || picture == null) return;
            picture.texture = texture;
            // keep the picture's own shape inside the box
            var fitter = picture.GetComponent<AspectRatioFitter>();
            if (fitter != null) fitter.aspectRatio = texture.width / Mathf.Max(1f, texture.height);
            picture.gameObject.SetActive(true);
            if (pictureFallback != null) pictureFallback.gameObject.SetActive(false);
        }

        public void SetSelected(bool on) { if (selectedOutline != null) selectedOutline.SetActive(on); }

        /// <summary>Product pictures downloaded during this visit (at most 30 kept; the oldest is let go first).</summary>
        static class Pictures
        {
            const int Keep = 30;
            static readonly Dictionary<string, Texture2D> loaded = new Dictionary<string, Texture2D>();
            static readonly Queue<string> order = new Queue<string>();
            static readonly HashSet<string> failed = new HashSet<string>();

            public static IEnumerator Load(string url, Action<Texture2D> done)
            {
                if (loaded.TryGetValue(url, out Texture2D have) && have != null) { done(have); yield break; }
                if (failed.Contains(url)) yield break;
                using (UnityWebRequest request = UnityWebRequestTexture.GetTexture(url, true))
                {
                    request.timeout = 10;
                    yield return request.SendWebRequest();
                    if (request.result != UnityWebRequest.Result.Success) { failed.Add(url); yield break; }
                    Texture2D texture = DownloadHandlerTexture.GetContent(request);
                    if (texture == null) { failed.Add(url); yield break; }
                    if (!loaded.ContainsKey(url))
                    {
                        loaded[url] = texture; order.Enqueue(url);
                        while (order.Count > Keep) { string old = order.Dequeue(); if (loaded.TryGetValue(old, out Texture2D t) && t != null) UnityEngine.Object.Destroy(t); loaded.Remove(old); }
                    }
                    done(loaded.TryGetValue(url, out Texture2D kept) ? kept : texture);
                }
            }
        }
    }
}
