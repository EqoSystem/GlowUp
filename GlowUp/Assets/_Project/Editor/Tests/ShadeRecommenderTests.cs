using System.Collections.Generic;
using GlowUp.Data;
using GlowUp.Scan;
using NUnit.Framework;

namespace GlowUp.Tests
{
    /// <summary>Owner QA #6 (1 Dec 2026): AR Try-On's "Recommended for you" uses real products and shades, one per brand.</summary>
    public class ShadeRecommenderTests
    {
        static readonly string[] CleanList = { "Water", "Glycerin", "Dimethicone", "Mica", "Silica" };
        const string LightShade = "#C8A08C", FairShade = "#E6BEAA", DeepShade = "#82553C";      // ITA about 50, 63 and -23

        static UserProfileData User(string tone) => new UserProfileData
        {
            age = 25, skinType = "Normal", skinTone = tone, knownAllergens = new List<string> { UserProfileData.NoKnownAllergens }
        };

        static BrandData Brand(string name) => new BrandData { id = "b_" + name, name = name, category = "Makeup", status = "Active" };

        static ProductData Product(string brand, string type, string name, params string[] shades) => new ProductData
        {
            id = "p_" + brand + "_" + name, name = name, brandId = "b_" + brand, brandName = brand, cosmeticType = type, status = "Active",
            recommendable = true, reviewed = true, ingredients = new List<string>(CleanList), shades = new List<string>(shades),
            shadeCodes = new List<string>(), shadeNames = new List<string>()
        };

        static List<BrandData> Brands(params string[] names) { var list = new List<BrandData>(); foreach (string n in names) list.Add(Brand(n)); return list; }

        [Test]
        public void OneProductPerBrandAndAtLeastFiveBrandsWhenThereAreFive()
        {
            var products = new List<ProductData>
            {
                Product("A", "Lipstick", "A1", "#C24B62"), Product("A", "Lipstick", "A2", "#B5463F"), Product("A", "Lip Gloss", "A3", "#E98A9B"),
                Product("B", "Lipstick", "B1", "#C24B62"), Product("C", "Lip Tint", "C1", "#D45D79"), Product("D", "Lipstick", "D1", "#A63A50"),
                Product("E", "Lip Gloss", "E1", "#F08F7A"), Product("F", "Lipstick", "F1", "#8E2F3C")
            };
            List<ShadeRecommender.Pick> picks = ShadeRecommender.For(User("Medium"), products, Brands("A", "B", "C", "D", "E", "F"), ShadeAdvisor.Lips, null);
            Assert.AreEqual(6, picks.Count);
            var seen = new HashSet<string>();
            foreach (var p in picks) Assert.IsTrue(seen.Add(p.product.brandName), "one product per brand: " + p.product.brandName);
        }

        [Test]
        public void AFaceProductShowsItsShadeInTheUsersTone()
        {
            var products = new List<ProductData> { Product("A", "Skin Tint", "Tint", FairShade, LightShade, DeepShade) };
            List<ShadeRecommender.Pick> picks = ShadeRecommender.For(User("Light"), products, Brands("A"), ShadeAdvisor.Face, null);
            Assert.AreEqual(1, picks.Count);
            Assert.AreEqual(LightShade, picks[0].shadeHex);
            Assert.IsTrue(picks[0].toneMatched);
            StringAssert.Contains("Light", picks[0].reason);
        }

        [Test]
        public void AFaceProductWithoutAShadeInTheUsersToneIsLeftOut()
        {
            var products = new List<ProductData> { Product("A", "Foundation", "Deep only", DeepShade) };
            Assert.AreEqual(0, ShadeRecommender.For(User("Fair"), products, Brands("A"), ShadeAdvisor.Face, null).Count);
        }

        [Test]
        public void OnlyTheSamePartOfTheFaceAndNeverTheProductItself()
        {
            var tint = Product("A", "Skin Tint", "Tint", LightShade);
            var products = new List<ProductData> { tint, Product("B", "Lipstick", "Red", "#C24B62"), Product("C", "Powder", "Loose", "#F2DEC9"), Product("D", "Foundation", "Base", LightShade) };
            List<ShadeRecommender.Pick> picks = ShadeRecommender.For(User("Light"), products, Brands("A", "B", "C", "D"), ShadeAdvisor.Face, tint.id);
            Assert.AreEqual(1, picks.Count, "no lipstick for a skin tint, no face powder (always shown white), not the tint itself");
            Assert.AreEqual("Base", picks[0].product.name);
        }

        [Test]
        public void NoIngredientListOrNoShadeMeansNotRecommended()
        {
            var noList = Product("A", "Lipstick", "No list", "#C24B62"); noList.ingredients.Clear();
            var noShade = Product("B", "Lipstick", "No shade", "not a colour");
            Assert.AreEqual(0, ShadeRecommender.For(User("Medium"), new List<ProductData> { noList, noShade }, Brands("A", "B"), ShadeAdvisor.Lips, null).Count);
        }

        [Test]
        public void LipsShowTheFirstListedShadeWithoutAToneClaim()
        {
            var p = Product("A", "Lipstick", "Red", "c24b62", "#B5463F");
            p.shadeCodes = new List<string> { "120", "130" }; p.shadeNames = new List<string> { "Ruby", "" };
            List<ShadeRecommender.Pick> picks = ShadeRecommender.For(User("Tan"), new List<ProductData> { p }, Brands("A"), ShadeAdvisor.Lips, null);
            Assert.AreEqual("#C24B62", picks[0].shadeHex);
            Assert.AreEqual("120 Ruby", picks[0].shadeLabel);
            Assert.IsFalse(picks[0].toneMatched);
            Assert.AreEqual(ShadeRecommender.ReasonSafe, picks[0].reason);
        }

        [Test]
        public void TheSummarySaysWhenThereAreFewerThanFiveBrands()
        {
            StringAssert.StartsWith("Only 2 brands", ShadeRecommender.Summary(2, "Lips"));
            StringAssert.StartsWith("Only 1 brand matches", ShadeRecommender.Summary(1, "Lips"));
            StringAssert.StartsWith("No products of this kind", ShadeRecommender.Summary(0, "Eyes"));
            StringAssert.StartsWith("5 brands", ShadeRecommender.Summary(5, "Face"));
        }
    }
}
