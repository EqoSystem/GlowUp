namespace GlowUp.Data
{
    /// <summary>
    /// A product's texture (finish), as the website stores it in products/{id}.finish and AR Try-On shows it:
    /// matte, satin, glossy, shimmer or metallic. Anything else counts as "not known" (""). Old products have no
    /// finish at all, which is fine: AR Try-On then uses the AI's guess or one from the kind of product.
    /// </summary>
    public static class ProductFinish
    {
        /// <summary>The five textures, in the order the website and AR Try-On list them.</summary>
        public static readonly string[] Names = { "matte", "satin", "glossy", "shimmer", "metallic" };

        /// <summary>The finish in lower case when it is one of the five, otherwise "". ("Gloss" and "Glossy" both become glossy.)</summary>
        public static string Clean(string finish)
        {
            string f = (finish ?? "").Trim().ToLowerInvariant();
            if (f == "gloss" || f == "shine" || f == "shiny") f = "glossy";
            if (f == "metal" || f == "foil") f = "metallic";
            if (f == "shimmery" || f == "glitter" || f == "sparkle") f = "shimmer";
            return System.Array.IndexOf(Names, f) >= 0 ? f : "";
        }

        /// <summary>The saved finish; when none is saved, "matte" for a product with the word "matte" in its name ("Lumi-Matte")
        /// and no other texture word. The website does the same in the product form (importFormat.js, finishOf).</summary>
        public static string Of(string finish, string productName)
        {
            string saved = Clean(finish);
            if (saved.Length > 0) return saved;
            string[] words = TextKey.Normalize(productName).Split(' ');
            bool matte = false;
            foreach (string word in words)
            {
                string texture = Clean(word);
                if (texture == "matte") matte = true;
                else if (texture.Length > 0) return "";
            }
            return matte ? "matte" : "";
        }

        /// <summary>True when this is one of the five textures (in any case).</summary>
        public static bool IsKnown(string finish) => Clean(finish).Length > 0;
    }
}
