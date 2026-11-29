using GlowUp.AR;
using NUnit.Framework;

namespace GlowUp.Tests
{
    /// <summary>
    /// Where AR Try-On's texture comes from (panel revision of 22 Nov 2026; no texture chips since 29 Nov 2026):
    /// the website's texture for the product, then the scan's, then the usual one for the kind, then the default.
    /// </summary>
    public class ArTexturePreferenceTests
    {
        static readonly string[] Names = { "matte", "satin", "glossy", "shimmer", "metallic" };

        [Test]
        public void TheWebsitesTextureWinsOverEverything()
        {
            Assert.AreEqual("shimmer", ArTexturePreference.Choose("shimmer", "matte", "Lip Gloss", Names, "satin", out var source));
            Assert.AreEqual(ArTexturePreference.Source.Product, source);
            // written any way on the website ("Glossy", "gloss"), it is still understood
            Assert.AreEqual("glossy", ArTexturePreference.Choose("Gloss", "", "Lipstick", Names, "satin", out _));
        }

        [Test]
        public void ThenWhatTheScanRead()
        {
            Assert.AreEqual("matte", ArTexturePreference.Choose("", "matte", "Lip Gloss", Names, "satin", out var source));
            Assert.AreEqual(ArTexturePreference.Source.Scan, source);
        }

        [Test]
        public void ThenTheUsualTextureOfTheKindThenTheDefault()
        {
            Assert.AreEqual("glossy", ArTexturePreference.Choose(null, "", "Lip Gloss", Names, "satin", out var s1));
            Assert.AreEqual(ArTexturePreference.Source.Kind, s1);
            Assert.AreEqual("matte", ArTexturePreference.Choose(null, "", "Foundation", Names, "satin", out _));
            Assert.AreEqual("matte", ArTexturePreference.Choose(null, "", "Powder", Names, "satin", out _));
            Assert.AreEqual("shimmer", ArTexturePreference.Choose(null, "", "Highlighter", Names, "satin", out _));
            Assert.AreEqual("satin", ArTexturePreference.Choose(null, "", "Blush", Names, "satin", out var s3));
            Assert.AreEqual(ArTexturePreference.Source.Default, s3);
            Assert.AreEqual("satin", ArTexturePreference.Choose(null, "", "Lipstick", Names, "satin", out _));   // a lipstick comes in every texture
        }

        [Test]
        public void AnUnknownNameIsNeverUsed()
        {
            Assert.AreEqual("satin", ArTexturePreference.Choose("wet", "dewy", "Blush", Names, "satin", out var source));
            Assert.AreEqual(ArTexturePreference.Source.Default, source);
        }

        // every kind of make-up the website offers (FIRESTORE_SCHEMA.md, products.cosmeticType) and the part AR Try-On puts it on
        [TestCase("Lipstick", "Lips")] [TestCase("Lip Gloss", "Lips")] [TestCase("Lip Tint", "Lips")] [TestCase("Lip Liner", "Lips")]
        [TestCase("Foundation", "Face")] [TestCase("Concealer", "Face")] [TestCase("Powder", "Face")]
        [TestCase("Blush", "Cheeks")] [TestCase("Bronzer", "Cheeks")] [TestCase("Highlighter", "Cheeks")] [TestCase("Contour", "Cheeks")]
        [TestCase("Eyeshadow", "Eyes")] [TestCase("Eyeliner", "Eyes")] [TestCase("Mascara", "Eyes")] [TestCase("Brow", "Brows")]
        public void EveryKindGoesOnItsOwnPartWithoutChips(string kind, string part)
        {
            Assert.AreEqual(part, GlowUp.Scan.ShadeAdvisor.AreaFor(kind));
            Assert.IsFalse(GlowUp.Scan.ShadeAdvisor.HasNoColour(kind), kind + " has a colour to show");
        }

        [TestCase("Primer")] [TestCase("Setting Spray")] [TestCase("Fixing Mist")]
        public void AKindWithoutColourIsNotPaintedOnTheLips(string kind)
        {
            Assert.IsTrue(GlowUp.Scan.ShadeAdvisor.HasNoColour(kind));
        }

        [Test]
        public void TheLineSaysPartTextureAndWhereItCameFromInFewWords()
        {
            Assert.AreEqual("Lips · Glossy · from the product's details",
                            ArTexturePreference.Line("Lips", "glossy", ArTexturePreference.Source.Product));
            StringAssert.Contains("scan", ArTexturePreference.SourceLine(ArTexturePreference.Source.Scan));
            // short enough for one line on the screen (the longest part and texture names)
            foreach (ArTexturePreference.Source source in System.Enum.GetValues(typeof(ArTexturePreference.Source)))
                Assert.LessOrEqual(ArTexturePreference.Line("Cheeks", "metallic", source).Length, 46);
        }
    }
}
