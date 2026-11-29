using System;

namespace GlowUp.Scan
{
    /// <summary>
    /// Reading a pack held at ANY angle. The phone's text reader reads lines that are turned up to about 45 degrees, so
    /// turning the picture by 0, 90, 180 or 270 degrees brings every line on a pack (sideways, upside down, slanted)
    /// within its reach. This decides which turn each picture gets, turns the pixels, and puts what was read back where
    /// it is in the upright picture.
    ///
    /// Which turn: most pictures are read upright. Every third one tries a turn: first the turn the reader's own line
    /// angles point to, otherwise 90, 270 and 180 in turn. When one turn keeps reading clearly more than upright (the
    /// user holds the pack sideways), that turn becomes the main one and upright is the one that is tried now and then.
    ///
    /// Plain C#, no Unity objects: the Editor tests (ScanOrientationTests) run it without a camera.
    /// </summary>
    public sealed class ScanOrientation
    {
        /// <summary>The turns that are tried, clockwise in degrees.</summary>
        public static readonly int[] Turns = { 0, 90, 180, 270 };
        /// <summary>Lines with a smaller angle than this count as upright (the reader manages them without a turn).</summary>
        public const float UprightWithin = 45f;
        /// <summary>A turn becomes the main one when it reads this much more than upright...</summary>
        public const float WinsBy = 1.25f;
        /// <summary>...and at least this much (sum of how sure the reader was of its usable lines).</summary>
        public const float WinsAtLeast = 0.8f;
        /// <summary>How quickly the score of a turn follows its newest reading (0 to 1).</summary>
        const float Follow = 0.4f;

        readonly float[] score = new float[4];
        readonly int[] tries = new int[4];
        int count, cycle, hint = -1;

        /// <summary>The turn most pictures get now: 0 until another turn clearly reads more.</summary>
        public int Main { get; private set; }

        /// <summary>A new scan: everything learnt is forgotten.</summary>
        public void Reset()
        {
            Array.Clear(score, 0, score.Length);
            Array.Clear(tries, 0, tries.Length);
            count = cycle = 0; hint = -1; Main = 0;
        }

        /// <summary>The turn for the next whole picture (close looks at small print are always read upright).</summary>
        public int Next()
        {
            count++;
            if (count % 3 != 0) return Main;
            // the try: the turn the line angles point to first, then each of the others in turn
            if (hint >= 0 && hint != Main) { int t = hint; hint = -1; return t; }
            for (int i = 0; i < Turns.Length; i++)
            {
                int t = ProbeOrder[cycle++ % ProbeOrder.Length];
                if (t != Main) return t;
            }
            return 0;
        }

        static readonly int[] ProbeOrder = { 90, 270, 180, 0 };

        /// <summary>
        /// What a picture read with this turn gave (after <see cref="BackToUpright"/>): the score of the turn follows it,
        /// and the main turn is chosen again. `usableConfidence` = lines below it count for nothing.
        /// </summary>
        public void Learn(int turn, FrameReading reading, float usableConfidence)
        {
            int i = IndexOf(turn);
            if (i < 0 || reading == null) return;
            float read = 0f;
            int upright = 0, turned = 0; float turnedAngle = 0f;
            foreach (FrameReading.Line line in reading.lines)
            {
                if (line == null || line.confidence < usableConfidence || string.IsNullOrWhiteSpace(line.text) || line.text.Trim().Length < 3) continue;
                read += line.confidence;
                if (Math.Abs(line.angle) <= UprightWithin) upright++; else { turned++; turnedAngle = line.angle; }
            }
            read = Math.Min(read, 12f);                   // a page of small print does not outweigh everything
            score[i] = tries[i] == 0 ? read : score[i] + (read - score[i]) * Follow;
            tries[i]++;
            // the reader saw lines standing at an angle: the turn that makes them upright is tried next
            if (turned > upright) hint = Normalise(turn + TurnFor(turnedAngle));
            ChooseMain();
        }

        void ChooseMain()
        {
            int best = 0;
            for (int i = 1; i < 4; i++)
                if (tries[i] >= 2 && score[i] > score[best]) best = i;
            int current = IndexOf(Main);
            // the main turn changes only when the other one is clearly better (no flicking back and forth)
            float against = score[current];
            if (best != current && score[best] >= against * WinsBy && score[best] - against >= WinsAtLeast) Main = Turns[best];
        }

        /// <summary>The clockwise turn that makes a line standing at this angle (clockwise positive) upright: 0, 90, 180 or 270.</summary>
        public static int TurnFor(float angle)
        {
            float a = angle % 360f;
            if (a > 180f) a -= 360f;
            if (a < -180f) a += 360f;
            if (Math.Abs(a) <= UprightWithin) return 0;
            if (a > UprightWithin && a <= 180f - UprightWithin) return 270;      // standing turned right: turn the picture back left
            if (a < -UprightWithin && a >= -180f + UprightWithin) return 90;
            return 180;
        }

        static int Normalise(int degrees) => ((degrees % 360) + 360) % 360;

        static int IndexOf(int turn)
        {
            for (int i = 0; i < Turns.Length; i++) if (Turns[i] == Normalise(turn)) return i;
            return -1;
        }

        /// <summary>
        /// The picture turned clockwise by 90, 180 or 270 degrees (into `turned`, made bigger when needed). `pixels` are
        /// row by row from the top. Afterwards the picture is `turnedWidth` x `turnedHeight`.
        /// </summary>
        public static int[] Turn(int[] pixels, int width, int height, int degrees, ref int[] turned, out int turnedWidth, out int turnedHeight)
        {
            degrees = Normalise(degrees);
            int length = width * height;
            if (turned == null || turned.Length < length) turned = new int[length];
            turnedWidth = degrees == 180 ? width : height;
            turnedHeight = degrees == 180 ? height : width;
            for (int y = 0; y < height; y++)
            {
                int row = y * width;
                for (int x = 0; x < width; x++)
                {
                    int to;
                    if (degrees == 90) to = x * height + (height - 1 - y);                // the left side becomes the top
                    else if (degrees == 270) to = (width - 1 - x) * height + y;           // the right side becomes the top
                    else if (degrees == 180) to = (height - 1 - y) * width + (width - 1 - x);
                    else to = row + x;
                    turned[to] = pixels[row + x];
                }
            }
            return turned;
        }

        /// <summary>
        /// A reading of a turned picture, put back into the upright picture: every line's box and the barcode's box are
        /// where they are in the upright picture, so the outlines on the camera picture fit. The angle of each line
        /// stays as the reader measured it in the turned picture.
        /// </summary>
        public static void BackToUpright(FrameReading reading, int degrees)
        {
            degrees = Normalise(degrees);
            if (reading == null || degrees == 0) return;
            foreach (FrameReading.Line line in reading.lines)
            {
                if (line == null) continue;
                Back(degrees, line.left, line.top, line.right, line.bottom, out line.left, out line.top, out line.right, out line.bottom);
            }
            if (reading.barcodeRight > reading.barcodeLeft || reading.barcodeBottom > reading.barcodeTop)
                Back(degrees, reading.barcodeLeft, reading.barcodeTop, reading.barcodeRight, reading.barcodeBottom,
                     out reading.barcodeLeft, out reading.barcodeTop, out reading.barcodeRight, out reading.barcodeBottom);
        }

        /// <summary>One box (0 to 1, from the top-left corner) of the turned picture, as a box of the upright picture.</summary>
        public static void Back(int degrees, float l, float t, float r, float b, out float left, out float top, out float right, out float bottom)
        {
            switch (Normalise(degrees))
            {
                case 90:  left = t;      right = b;      top = 1f - r; bottom = 1f - l; break;
                case 270: left = 1f - b; right = 1f - t; top = l;      bottom = r;      break;
                case 180: left = 1f - r; right = 1f - l; top = 1f - b; bottom = 1f - t; break;
                default:  left = l;      right = r;      top = t;      bottom = b;      break;
            }
        }
    }
}
