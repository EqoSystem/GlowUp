using System;
using System.Collections.Generic;
using GlowUp.Data;
using GlowUp.Onboarding;
using UnityEngine;

namespace GlowUp.Scan
{
    /// <summary>
    /// "Recommended for you" in AR Try-On (owner QA #6, 1 Dec 2026): real products and real shades from the database, for the part
    /// of the face of the chosen product, from as many DIFFERENT brands as there are (one product per brand).
    ///
    /// A product is shown only when ProductRecommender lets it through for this user (make-up, Active, marked recommendable, an
    /// ingredient list that the app can check fully, old enough, not one ingredient flagged for the user's allergens, skin type or
    /// conditions). A product without an ingredient list is never shown: a missing list is not taken as safe.
    ///
    /// The shade: for foundation, skin tint, BB/CC cream and concealer, the listed shade whose colour falls in the user's skin tone by
    /// the Individual Typology Angle (the same method as Find My Tone); a product without such a shade is left out. For lips, cheeks,
    /// eyes and brows no data says which colour suits which tone, so the product's first listed shade is shown and the reason says
    /// only what was checked. Undertone is not used: the profile does not hold one yet. Nothing is invented: every brand, product,
    /// shade and colour comes from the database.
    /// </summary>
    public static class ShadeRecommender
    {
        /// <summary>The number of different brands asked for (fewer only when fewer match).</summary>
        public const int WantedBrands = 5;

        public static string ReasonTone = "In your {0} range by colour. No ingredient flagged for you.";
        public static string ReasonNoTone = "No ingredient flagged for you. Add your skin tone to match shades.";
        public static string ReasonSafe = "No ingredient flagged for your profile.";

        /// <summary>The middle of each tone's ITA range (Fair ... Dark), used to put the closest shade first.</summary>
        static readonly float[] ToneMiddle = { 65f, 48f, 34.5f, 19f, -10f, -45f };

        public class Pick
        {
            public ProductData product;
            public ScanRecord record;           // the analysis made for this user (ProductRecommender)
            public string shadeHex;             // "#RRGGBB", one of the product's listed shades
            public string shadeLabel;           // "120 Ivory" ("" when the database has neither a code nor a name)
            public string reason;
            public bool toneMatched;
            internal float score;               // lower = shown first
        }

        /// <summary>
        /// Up to `maxCards` picks for `area` (ShadeAdvisor.Lips, Cheeks, Eyes, Face, Brows), at most one per brand, the best first.
        /// `excludeProductId` = the product being tried (not recommended to itself).
        /// </summary>
        public static List<Pick> For(UserProfileData who, IEnumerable<ProductData> products, IEnumerable<BrandData> brands, string area,
                                     string excludeProductId, int maxCards = 10)
        {
            var result = new List<Pick>();
            if (products == null || string.IsNullOrEmpty(area)) return result;
            who = who ?? new UserProfileData();
            int tone = Array.FindIndex(SkinToneMatch.Names, n => string.Equals(n, (who.skinTone ?? "").Trim(), StringComparison.OrdinalIgnoreCase));
            bool faceBase = area == ShadeAdvisor.Face;

            bool Fits(ProductData p) =>
                p != null && p.id != excludeProductId && ShadeAdvisor.KnowsArea(p.cosmeticType) && ShadeAdvisor.AreaFor(p.cosmeticType) == area
                && !ShadeAdvisor.HasNoColour(p.cosmeticType) && !ShadeAdvisor.IsFacePowder(p.cosmeticType) && FirstShade(p) >= 0;

            var candidates = new List<Pick>();
            foreach (ProductRecommender.Pick passed in ProductRecommender.For(who, products, brands, int.MaxValue, Fits))
            {
                ProductData p = passed.product;
                var pick = new Pick { product = p, record = passed.record };
                int at;
                if (faceBase && tone >= 0)
                {
                    at = ShadeInTone(p, tone, out float distance);
                    if (at < 0) continue;                                // no shade of this product in the user's tone
                    pick.toneMatched = true; pick.score = distance;
                    pick.reason = string.Format(ReasonTone, SkinToneMatch.Names[tone]);
                }
                else
                {
                    at = FirstShade(p);
                    pick.score = -p.scans;                               // better known products first
                    pick.reason = faceBase ? ReasonNoTone : ReasonSafe;
                }
                pick.shadeHex = NormalHex(p.shades[at]);
                pick.shadeLabel = LabelOf(p, at);
                candidates.Add(pick);
            }

            // brand diversity: the best product of each brand, brands in the order of their best product
            candidates.Sort((a, b) => a.score.CompareTo(b.score));
            var brandsSeen = new HashSet<string>();
            foreach (Pick pick in candidates)
            {
                if (result.Count >= maxCards) break;
                string brand = TextKey.Normalize(string.IsNullOrWhiteSpace(pick.product.brandName) ? pick.product.brandId : pick.product.brandName);
                if (!brandsSeen.Add(brand)) continue;
                result.Add(pick);
            }
            return result;
        }

        /// <summary>The index of the product's listed shade in the user's tone, nearest its middle; -1 = none.</summary>
        public static int ShadeInTone(ProductData p, int tone, out float distance)
        {
            distance = float.MaxValue;
            int best = -1;
            if (p == null || p.shades == null || tone < 0 || tone >= ToneMiddle.Length) return -1;
            for (int i = 0; i < p.shades.Count; i++)
            {
                string hex = NormalHex(p.shades[i]);
                if (hex == null || !ColorUtility.TryParseHtmlString(hex, out Color c)) continue;
                Vector3 lab = SkinToneMatch.Lab(c);
                if (lab.z <= 0f) continue;                              // not a skin colour
                float ita = SkinToneMatch.Ita(lab);
                if (SkinToneMatch.IndexOfIta(ita) != tone) continue;
                float d = Mathf.Abs(ita - ToneMiddle[tone]);
                if (d < distance) { distance = d; best = i; }
            }
            return best;
        }

        static int FirstShade(ProductData p)
        {
            if (p == null || p.shades == null) return -1;
            for (int i = 0; i < p.shades.Count; i++) if (NormalHex(p.shades[i]) != null) return i;
            return -1;
        }

        static string LabelOf(ProductData p, int i)
        {
            string code = p.shadeCodes != null && i < p.shadeCodes.Count ? (p.shadeCodes[i] ?? "").Trim() : "";
            string name = p.shadeNames != null && i < p.shadeNames.Count ? (p.shadeNames[i] ?? "").Trim() : "";
            return (code + " " + name).Trim();
        }

        /// <summary>"#c24b62" or "C24B62" -> "#C24B62"; null when it is not a colour.</summary>
        public static string NormalHex(string hex)
        {
            if (string.IsNullOrWhiteSpace(hex)) return null;
            string h = hex.Trim(); if (!h.StartsWith("#")) h = "#" + h;
            return h.Length == 7 && ColorUtility.TryParseHtmlString(h, out _) ? h.ToUpperInvariant() : null;
        }

        /// <summary>The line above the cards: how many brands, and what is not used yet.</summary>
        public static string Summary(int brands, string area)
        {
            if (brands == 0) return "No products of this kind match your profile yet.";
            if (brands < WantedBrands) return "Only " + brands + (brands == 1 ? " brand matches" : " brands match") + " your profile so far.";
            return brands + " brands for your profile. Undertone isn't used yet.";
        }
    }
}
