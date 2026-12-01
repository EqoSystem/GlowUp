using System.Collections.Generic;
using GlowUp.Data;
using GlowUp.Onboarding;
using NUnit.Framework;

namespace GlowUp.EditorTools.Tests
{
    /// <summary>Step 4 allergen picker (owner, 2 Dec 2026): only checked database entries, found by name, INCI name or other name.</summary>
    public class AllergenPickerTests
    {
        static IngredientData I(string name, string tech = "", string source = "admin", bool reviewed = true, bool generic = false, params string[] aliases)
            => new IngredientData { name = name, techName = tech, source = source, reviewed = reviewed, generic = generic, aliases = new List<string>(aliases) };

        static readonly List<IngredientData> Db = new List<IngredientData>
        {
            I("Methylparaben"),
            I("Propylparaben"),
            I("Water", "Aqua", aliases: new[] { "Aqua" }),
            I("Fragrance", "Parfum"),
            I("Linalool", source: "ai", reviewed: false),          // unreviewed AI look-up: never offered
            I("Paraben family", generic: true),                     // a family-only entry: never offered
        };

        [Test]
        public void ARandomWordFindsNothing()
        {
            Assert.IsEmpty(AllergenPicker.Search(Db, "Hotdog", 30, out _));
            Assert.IsEmpty(AllergenPicker.Search(Db, "SpongeBob", 30, out _));
        }

        [Test]
        public void UncheckedEntriesAreNeverOffered()
        {
            Assert.IsEmpty(AllergenPicker.Search(Db, "linalool", 30, out _));
            Assert.AreEqual(2, AllergenPicker.Search(Db, "paraben", 30, out _).Count, "the two parabens, not the family-only entry");
        }

        [Test]
        public void TheNameStartingWithWhatWasTypedComesFirstAndCaseDoesNotMatter()
        {
            var hits = AllergenPicker.Search(Db, "  PROPYL ", 30, out _);
            Assert.AreEqual("Propylparaben", hits[0].Key.name);
        }

        [Test]
        public void AnInciOrOtherNameFindsTheEntryAndSaysWhy()
        {
            var hits = AllergenPicker.Search(Db, "parfum", 30, out _);
            Assert.AreEqual("Fragrance", hits[0].Key.name);
            Assert.AreEqual("Parfum", hits[0].Value);
        }

        [Test]
        public void OneLetterIsNotASearchAndTheListIsCapped()
        {
            Assert.IsEmpty(AllergenPicker.Search(Db, "p", 30, out _));
            var hits = AllergenPicker.Search(Db, "paraben", 1, out int total);
            Assert.AreEqual(1, hits.Count); Assert.AreEqual(2, total);
        }
    }
}
