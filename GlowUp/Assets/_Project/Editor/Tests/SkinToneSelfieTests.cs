using System.Collections.Generic;
using GlowUp.Onboarding;
using NUnit.Framework;
using UnityEngine;

namespace GlowUp.Tests
{
    /// <summary>Panel revision of 22 Nov 2026: the selfie skin tone match and the list sources text.</summary>
    public class SkinToneSelfieTests
    {
        [Test]
        public void EveryTileColourMatchesItself()
        {
            for (int i = 0; i < SkinToneMatch.Palette.Length; i++)
                Assert.AreEqual(i, SkinToneMatch.Nearest(SkinToneMatch.Palette[i]), SkinToneMatch.Names[i]);
        }

        [Test]
        public void ANearbyColourPicksTheNearestTile()
        {
            Assert.AreEqual("Light", SkinToneMatch.NameOf(new Color32(0xF0, 0xDA, 0xC4, 255)));
            Assert.AreEqual("Dark", SkinToneMatch.NameOf(new Color32(0x55, 0x3C, 0x33, 255)));
            Assert.AreEqual("Medium", SkinToneMatch.NameOf(new Color32(0xD0, 0xA4, 0x6C, 255)));
        }

        [Test]
        public void TheMedianIgnoresAGlareAndAShadow()
        {
            var pixels = new System.Collections.Generic.List<Color32>();
            for (int i = 0; i < 9; i++) pixels.Add(new Color32(0xD4, 0xA8, 0x6F, 255));
            pixels.Add(new Color32(255, 255, 255, 255));          // glare
            pixels.Add(new Color32(0, 0, 0, 255));                // shadow
            Color32 m = SkinToneMatch.Median(pixels);
            Assert.AreEqual(0xD4, m.r); Assert.AreEqual(0xA8, m.g); Assert.AreEqual(0x6F, m.b);
        }

        [Test]
        public void NoPixelsAndNoPaletteNeverThrow()
        {
            Assert.DoesNotThrow(() => SkinToneMatch.Median(null));
            Assert.AreEqual(-1, SkinToneMatch.Nearest(new Color32(1, 2, 3, 255), new Color32[0]));
        }

        // ---------------------------------------------------------------- owner QA 1 Dec 2026: "always Tan"
        static List<IList<Color32>> Patches(params Color32[] colours)
        {
            var list = new List<IList<Color32>>();
            foreach (Color32 c in colours) { var p = new List<Color32>(); for (int i = 0; i < 100; i++) p.Add(c); list.Add(p); }
            return list;
        }

        [Test]
        public void ALightFaceSeenByAPhoneCameraIsNoLongerTan()
        {
            var lightSkinIndoors = new Color32(200, 160, 140, 255);           // the old nearest-tile match said Tan
            SkinToneMatch.ToneReading r = SkinToneMatch.Read(Patches(lightSkinIndoors, lightSkinIndoors, lightSkinIndoors), Vector3.one, 0.5f);
            Assert.AreEqual(SkinToneMatch.ReadProblem.None, r.problem);
            Assert.AreEqual("Light", SkinToneMatch.Names[r.index]);
        }

        [TestCase(80f, "Fair")] [TestCase(50f, "Light")] [TestCase(30f, "Medium")] [TestCase(20f, "Tan")] [TestCase(-10f, "Deep")] [TestCase(-45f, "Dark")]
        public void EveryToneCanBeReachedByItsAngle(float ita, string tone)
        {
            Assert.AreEqual(tone, SkinToneMatch.Names[SkinToneMatch.IndexOfIta(ita)]);
        }

        [Test]
        public void TheAngleBordersAreTheStandardOnes()
        {
            Assert.AreEqual(0, SkinToneMatch.IndexOfIta(55.1f)); Assert.AreEqual(1, SkinToneMatch.IndexOfIta(55f));
            Assert.AreEqual(2, SkinToneMatch.IndexOfIta(41f)); Assert.AreEqual(3, SkinToneMatch.IndexOfIta(28f));
            Assert.AreEqual(4, SkinToneMatch.IndexOfIta(10f)); Assert.AreEqual(5, SkinToneMatch.IndexOfIta(-30f));
        }

        [Test]
        public void AFairAndADarkFaceGetTheirOwnTones()
        {
            Assert.AreEqual("Fair", SkinToneMatch.Names[SkinToneMatch.Read(Patches(new Color32(230, 190, 170, 255)), Vector3.one, 0.5f).index]);
            Assert.AreEqual("Dark", SkinToneMatch.Names[SkinToneMatch.Read(Patches(new Color32(85, 55, 42, 255)), Vector3.one, 0.4f).index]);
        }

        [Test]
        public void AWarmBulbIsCorrectedByTheWhiteWallBehind()
        {
            var warmFace = new Color32(215, 160, 115, 255);                   // light skin under a yellow bulb
            Assert.AreEqual("Medium", SkinToneMatch.Names[SkinToneMatch.Read(Patches(warmFace), Vector3.one, 0.5f).index], "uncorrected");
            var wall = new List<Color32>(); for (int i = 0; i < 400; i++) wall.Add(new Color32(240, 215, 170, 255));
            Vector3 gain = SkinToneMatch.WhiteGain(wall);
            Assert.Less(gain.x, 1f); Assert.Greater(gain.z, 1f);
            Assert.AreEqual("Light", SkinToneMatch.Names[SkinToneMatch.Read(Patches(warmFace), gain, 0.5f).index], "corrected");
        }

        [Test]
        public void NothingBrightAroundTheFaceChangesNothing()
        {
            var dim = new List<Color32>(); for (int i = 0; i < 400; i++) dim.Add(new Color32(60, 50, 40, 255));
            Assert.AreEqual(Vector3.one, SkinToneMatch.WhiteGain(dim));
        }

        [Test]
        public void ABadPhotoGivesNoToneAtAll()
        {
            var skin = new Color32(200, 160, 140, 255);
            AssertProblem(SkinToneMatch.ReadProblem.TooDark, SkinToneMatch.Read(Patches(skin), Vector3.one, 0.03f));
            AssertProblem(SkinToneMatch.ReadProblem.TooDark, SkinToneMatch.Read(Patches(new Color32(10, 8, 6, 255)), Vector3.one, 0.3f));
            AssertProblem(SkinToneMatch.ReadProblem.TooBright, SkinToneMatch.Read(Patches(new Color32(255, 255, 255, 255)), Vector3.one, 0.9f));
            AssertProblem(SkinToneMatch.ReadProblem.UnevenLight, SkinToneMatch.Read(Patches(skin, new Color32(110, 80, 70, 255)), Vector3.one, 0.4f));
            AssertProblem(SkinToneMatch.ReadProblem.NotSkin, SkinToneMatch.Read(Patches(new Color32(80, 120, 200, 255)), Vector3.one, 0.5f));
            AssertProblem(SkinToneMatch.ReadProblem.NoFace, SkinToneMatch.Read(new List<IList<Color32>>(), Vector3.one, 0.5f));
        }

        static void AssertProblem(SkinToneMatch.ReadProblem expected, SkinToneMatch.ToneReading r)
        {
            Assert.AreEqual(expected, r.problem);
            Assert.AreEqual(-1, r.index, "no tone when the photo cannot be trusted (never a default such as Tan)");
        }

        [Test]
        public void GlareShadowAndHairInAPatchAreLeftOut()
        {
            var patch = new List<Color32>();
            for (int i = 0; i < 60; i++) patch.Add(new Color32(200, 160, 140, 255));    // skin
            for (int i = 0; i < 15; i++) patch.Add(new Color32(255, 255, 255, 255));    // glare
            for (int i = 0; i < 15; i++) patch.Add(new Color32(20, 15, 12, 255));       // hair
            for (int i = 0; i < 10; i++) patch.Add(new Color32(120, 90, 80, 255));      // shadow
            Assert.IsTrue(SkinToneMatch.PatchColour(patch, out Color32 c, out _));
            Assert.AreEqual(200, c.r); Assert.AreEqual(160, c.g); Assert.AreEqual(140, c.b);
        }

        [Test]
        public void TheSourcesNameTheStudiesAndSayNotMedical()
        {
            StringAssert.Contains("Fitzpatrick", SkinListSources.ToneBody);
            StringAssert.Contains("Monk", SkinListSources.ToneBody);
            StringAssert.Contains("Baumann", SkinListSources.Body);
            StringAssert.Contains("not a medical", SkinListSources.Note.ToLowerInvariant());
        }
    }
}
