using GlowUp.Scan;
using NUnit.Framework;

namespace GlowUp.Tests
{
    /// <summary>
    /// Reading packs at any angle (ScanOrientation), the line angle the phone's reader hands over (FrameReader.Parse)
    /// and the contrast stretch for flat pictures (ScanContrast). No camera needed.
    /// </summary>
    public class ScanOrientationTests
    {
        // ------------------------------------------------------------------------------------ the reader's angle
        [Test]
        public void TheLinesAngleIsReadAndAnOlderReaderStillWorks()
        {
            string rows = "0.9\t0.1\t0.2\t0.6\t0.3\tMAYBELLINE\t-87.5\n"     // newer reader: the angle comes last
                        + "0.9\t0.1\t0.4\t0.6\t0.5\tFit Me\n"                // older reader: no angle
                        + "0.9\t0.1\t0.6\t0.6\t0.7\tFit Me\tMatte\n"         // a tab followed by words stays part of the text
                        + "0.9\t0.1\t0.8\t0.6\t0.9\tNo 12\t400";             // an angle out of range is pulled back
            FrameReading reading = FrameReader.Parse(rows, "");
            Assert.AreEqual(4, reading.lines.Count);
            Assert.AreEqual("MAYBELLINE", reading.lines[0].text);
            Assert.AreEqual(-87.5f, reading.lines[0].angle, 0.01f);
            Assert.AreEqual("Fit Me", reading.lines[1].text);
            Assert.AreEqual(0f, reading.lines[1].angle, 0.01f);
            Assert.AreEqual("Fit Me\tMatte", reading.lines[2].text);
            Assert.AreEqual("No 12", reading.lines[3].text);
            Assert.AreEqual(180f, reading.lines[3].angle, 0.01f);
        }

        // ------------------------------------------------------------------------------------ which turn makes a line upright
        [TestCase(0f, 0)]
        [TestCase(30f, 0)]        // slanted: the reader manages it as it is
        [TestCase(-44f, 0)]
        [TestCase(90f, 270)]      // standing turned right (clockwise): the picture is turned back left
        [TestCase(60f, 270)]
        [TestCase(-90f, 90)]
        [TestCase(-120f, 90)]
        [TestCase(180f, 180)]     // upside down
        [TestCase(-170f, 180)]
        [TestCase(150f, 180)]
        public void EveryAngleHasATurnThatMakesItUpright(float angle, int turn)
        {
            Assert.AreEqual(turn, ScanOrientation.TurnFor(angle));
            // after that turn the line is within the reader's reach
            float after = angle + turn;
            while (after > 180f) after -= 360f;
            while (after < -180f) after += 360f;
            Assert.LessOrEqual(System.Math.Abs(after), ScanOrientation.UprightWithin + 0.001f);
        }

        // ------------------------------------------------------------------------------------ turning pixels, and boxes back
        [TestCase(90)]
        [TestCase(180)]
        [TestCase(270)]
        public void APixelTurnedAndItsBoxPutBackLandWhereTheyStarted(int degrees)
        {
            // a 4 x 2 picture with one marked pixel at (x 3, y 0): the top-right corner
            const int w = 4, h = 2;
            var pixels = new int[w * h];
            pixels[0 * w + 3] = 7;
            int[] turned = null;
            ScanOrientation.Turn(pixels, w, h, degrees, ref turned, out int tw, out int th);
            Assert.AreEqual(degrees == 180 ? w : h, tw);
            Assert.AreEqual(degrees == 180 ? h : w, th);
            int at = System.Array.IndexOf(turned, 7);
            int x = at % tw, y = at / tw;
            // the box round that pixel in the turned picture, put back, is the box round it in the upright picture
            ScanOrientation.Back(degrees, (float)x / tw, (float)y / th, (x + 1f) / tw, (y + 1f) / th,
                                 out float left, out float top, out float right, out float bottom);
            Assert.AreEqual(3f / w, left, 0.001f);
            Assert.AreEqual(4f / w, right, 0.001f);
            Assert.AreEqual(0f, top, 0.001f);
            Assert.AreEqual(1f / h, bottom, 0.001f);
        }

        [Test]
        public void TurnedOneWayAndTheOtherIsThePictureAgain()
        {
            const int w = 5, h = 3;
            var pixels = new int[w * h];
            for (int i = 0; i < pixels.Length; i++) pixels[i] = i + 1;
            int[] a = null, b = null;
            ScanOrientation.Turn(pixels, w, h, 90, ref a, out int aw, out int ah);
            ScanOrientation.Turn(a, aw, ah, 270, ref b, out int bw, out int bh);
            Assert.AreEqual(w, bw); Assert.AreEqual(h, bh);
            for (int i = 0; i < pixels.Length; i++) Assert.AreEqual(pixels[i], b[i]);
        }

        // ------------------------------------------------------------------------------------ choosing the turn
        static FrameReading Lines(int count, float confidence, float angle = 0f)
        {
            var reading = new FrameReading();
            for (int i = 0; i < count; i++) reading.lines.Add(new FrameReading.Line { text = "LIPSTICK", confidence = confidence, angle = angle });
            return reading;
        }

        [Test]
        public void MostPicturesAreUprightAndEveryThirdTriesEachTurn()
        {
            var plan = new ScanOrientation();
            var seen = new System.Collections.Generic.List<int>();
            for (int i = 0; i < 9; i++) seen.Add(plan.Next());
            CollectionAssert.AreEqual(new[] { 0, 0, 90, 0, 0, 270, 0, 0, 180 }, seen);
        }

        [Test]
        public void APackHeldSidewaysMakesThatTurnTheMainOne()
        {
            var plan = new ScanOrientation();
            // upright reads nothing, the 90 degree turn reads the label: twice is enough
            for (int i = 0; i < 2; i++) { plan.Learn(0, Lines(0, 0f), 0.3f); plan.Learn(90, Lines(4, 0.9f), 0.3f); }
            Assert.AreEqual(90, plan.Main);
            // now most pictures are turned, and upright is tried now and then (so the user can turn the pack back)
            var seen = new System.Collections.Generic.List<int>();
            for (int i = 0; i < 12; i++) seen.Add(plan.Next());
            Assert.Greater(seen.FindAll(t => t == 90).Count, 6);
            Assert.Contains(0, seen);
            // the pack turned upright again: upright wins back
            for (int i = 0; i < 4; i++) { plan.Learn(0, Lines(4, 0.9f), 0.3f); plan.Learn(90, Lines(0, 0f), 0.3f); }
            Assert.AreEqual(0, plan.Main);
        }

        [Test]
        public void OneLuckyTurnDoesNotTakeOver()
        {
            var plan = new ScanOrientation();
            plan.Learn(0, Lines(3, 0.9f), 0.3f);
            plan.Learn(180, Lines(4, 0.9f), 0.3f);           // only once, and only a little more
            Assert.AreEqual(0, plan.Main);
        }

        [Test]
        public void LinesStandingSidewaysAreTriedTurnedNext()
        {
            var plan = new ScanOrientation();
            plan.Learn(0, Lines(3, 0.8f, 88f), 0.3f);         // the reader saw lines standing turned right
            plan.Next(); plan.Next();
            Assert.AreEqual(270, plan.Next());                // the try goes straight to the turn that makes them upright
        }

        [Test]
        public void ANewScanForgetsTheTurn()
        {
            var plan = new ScanOrientation();
            for (int i = 0; i < 2; i++) { plan.Learn(0, Lines(0, 0f), 0.3f); plan.Learn(270, Lines(4, 0.9f), 0.3f); }
            Assert.AreEqual(270, plan.Main);
            plan.Reset();
            Assert.AreEqual(0, plan.Main);
            Assert.AreEqual(0, plan.Next());
        }

        // ------------------------------------------------------------------------------------ contrast
        static int Grey(int v) => unchecked((int)0xFF000000) | (v << 16) | (v << 8) | v;

        [Test]
        public void AFlatPictureIsStretchedAndAGoodOneIsLeftAlone()
        {
            // dim print: greys between 100 and 140 only
            var flat = new int[400];
            for (int i = 0; i < flat.Length; i++) flat[i] = Grey(100 + (i % 41));
            int[] into = null;
            Assert.IsTrue(ScanContrast.Stretch(flat, flat.Length, ref into));
            ScanContrast.Spread(into, into.Length, out int low, out int high);
            Assert.Less(low, 20);
            Assert.Greater(high, 235);
            Assert.AreEqual(unchecked((int)0xFF000000), into[0] & unchecked((int)0xFF000000));   // still opaque

            // black text on white: good already
            var good = new int[400];
            for (int i = 0; i < good.Length; i++) good[i] = Grey((i / 4) % 2 == 0 ? 10 : 245);    // both inks among the pixels that are looked at
            int[] untouched = null;
            Assert.IsFalse(ScanContrast.Stretch(good, good.Length, ref untouched));
            Assert.IsNull(untouched);

            // a plain surface: nothing to bring out
            var plain = new int[400];
            for (int i = 0; i < plain.Length; i++) plain[i] = Grey(128 + (i % 5));
            Assert.IsFalse(ScanContrast.Stretch(plain, plain.Length, ref untouched));
        }
    }
}
