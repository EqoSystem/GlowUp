using System.Reflection;
using GlowUp.Scan;
using NUnit.Framework;
using TMPro;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace GlowUp.Tests
{
    /// <summary>
    /// Owner QA, 30 Nov 2026: a scanned or typed product that is not in the catalogue is said to be so in the owner's words
    /// ("Product not found in GlowUp's catalog."), on the real scan scene, after the controller has upgraded the sentences the
    /// scene still keeps; and the photo pop-up's title can be found so it is set when the pop-up opens.
    /// </summary>
    public class CatalogMissTests
    {
        const string ScenePath = "Assets/_Project/Scenes/AiSmartAnalysisScene.unity";
        const string Owner = "Product not found in GlowUp's catalog.";
        const BindingFlags Private = BindingFlags.Instance | BindingFlags.NonPublic;

        static string Field(object target, string name) => (string)target.GetType().GetField(name, Private).GetValue(target);

        [Test]
        public void EveryCatalogueMissMessageStartsWithTheOwnersSentence()
        {
            if (!System.IO.File.Exists(ScenePath)) Assert.Ignore("No scene " + ScenePath);
            Scene scene = EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            var flow = Object.FindObjectOfType<SmartScanFlowController>(true);
            Assert.IsNotNull(flow, "the scan scene has its flow controller");
            typeof(SmartScanFlowController).GetMethod("PlainWording", Private).Invoke(flow, null);
            foreach (string name in new[] { "msgFirebaseMiss", "msgCheckingOnline", "msgNotInCatalogLook", "msgNotInCatalog", "msgNotInCatalogNorOnline",
                                            "msgManualNotInCatalog", "msgManualNotInCatalogNoWeb" })
                StringAssert.StartsWith(Owner.TrimEnd('.'), Field(flow, name), name + " says the owner's sentence");
            StringAssert.Contains("Analyse again", Field(flow, "msgManualNotInCatalog"), "the typed miss says how to check product pages");
            StringAssert.Contains("Look it up", Field(flow, "msgNotInCatalogLook"), "the scanned miss says how to check product pages");
            StringAssert.DoesNotContain("Firebase", Field(flow, "msgLookingUp"), "Look it up speaks plain words (the scene said Firebase)");
        }

        [Test]
        public void ThePhotoMissSaysTheOwnersSentenceWithAndWithoutABarcode()
        {
            if (!System.IO.File.Exists(ScenePath)) Assert.Ignore("No scene " + ScenePath);
            EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            var snapshot = Object.FindObjectOfType<ScanSnapshotController>(true);
            Assert.IsNotNull(snapshot);
            MethodInfo words = typeof(ScanSnapshotController).GetMethod("NotInCatalogueWords", Private);
            FieldInfo barcode = typeof(ScanSnapshotController).GetField("barcodeSeen", Private);
            barcode.SetValue(snapshot, "");
            StringAssert.StartsWith(Owner, (string)words.Invoke(snapshot, null), "a photo that matched nothing");
            barcode.SetValue(snapshot, "4800888123456");
            string withCode = (string)words.Invoke(snapshot, null);
            StringAssert.StartsWith(Owner.TrimEnd('.'), withCode, "a photo whose barcode matched nothing");
            StringAssert.Contains("4800888123456", withCode, "the barcode is named");
            barcode.SetValue(snapshot, "");
        }

        [Test]
        public void ThePhotoPopUpTitleCanBeFoundAndTheOldPromptIsReplaced()
        {
            if (!System.IO.File.Exists(ScenePath)) Assert.Ignore("No scene " + ScenePath);
            EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            var snapshot = Object.FindObjectOfType<ScanSnapshotController>(true);
            Assert.IsNotNull(snapshot, "the scan scene has its photo pop-up");
            object panel = typeof(ScanSnapshotController).GetField("panel", Private).GetValue(snapshot);
            Assert.IsNotNull(panel, "the pop-up is connected");
            var title = (TMP_Text)typeof(ScanSnapshotController).GetMethod("TitleOf", BindingFlags.Static | BindingFlags.NonPublic)
                .Invoke(null, new object[] { ((Component)panel).transform });
            Assert.IsNotNull(title, "PopupTitle is found under the pop-up");
            Assert.AreEqual("Not in GlowUp's catalog", Field(snapshot, "msgTitle"));
            string prompt = Field(snapshot, "msgPromptV2");
            Assert.IsTrue(prompt == Owner || prompt == "This product isn't in our catalog yet.", "the prompt is the owner's sentence, or the old one Offer replaces: " + prompt);
        }
    }
}
