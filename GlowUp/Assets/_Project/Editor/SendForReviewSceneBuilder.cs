using GlowUp.Common;
using GlowUp.Review;
using GlowUp.Scan;
using GlowUp.Theme;
using TMPro;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;
using A = GlowUp.EditorTools.AppKit;
using Kit = GlowUp.EditorTools.OnboardingKit;

namespace GlowUp.EditorTools
{
    /// <summary>
    /// Menu: GlowUp > Build Scene > 17 Send for Review. The one new screen of the redesign plan (27 November 2026): a product GlowUp
    /// could not find is sent to the admins as confirmed text only. Built from the existing parts (AppKit header with the Back arrow
    /// top left, fields, pill buttons, the confirm dialog, the camera picture of AI Smart Scan); no new animation.
    /// Every object is a scene object; texts and timings are Inspector fields on SendForReviewController.
    /// </summary>
    public static class SendForReviewSceneBuilder
    {
        const float FieldH = Kit.FieldHeight;

        [MenuItem("GlowUp/Build Scene/17 Send for Review", false, 127)]
        public static void Build()
        {
            A.AppScreen s = A.Begin(SceneNames.SendForReview, "Send for Review", true, "SendForReviewCard");
            Transform card = s.card;

            // ---------------- the form ----------------
            GameObject form = A.Node(card, "FormPanel");
            A.Between(form.transform, A.HeaderBottom, 30, 30, 30);
            ScrollRect scroll = A.Scroll(form.transform, "FormScrollView", out RectTransform content, 18, 12, 18, 6, 40);

            // messages that show only when they apply, at the top of the form
            GameObject cameraOff = StatusCard(content, "CameraOffCard", ThemeRole.SurfaceAlt, "Camera is off", "Allow the camera to scan the barcode or take photos.", 220);
            Button openSettings = A.PillButton(cameraOff.transform, "OpenSettingsButton", "Open Settings", 30, ThemeRole.Background, ThemeRole.AccentText);
            A.Share(openSettings.transform, 0f, 0.5f, 12, 18, 330 - 18 - 88); A.Outline(openSettings.transform, ThemeRole.Accent, 88f);
            Button offGallery = A.PillButton(cameraOff.transform, "ChooseFromGalleryButton", "Choose from gallery", 30, ThemeRole.Background, ThemeRole.AccentText);
            A.Share(offGallery.transform, 0.5f, 1f, 12, 18, 330 - 18 - 88); A.Outline(offGallery.transform, ThemeRole.Accent, 88f);
            A.Shrink(A.LabelOf(offGallery), 20);
            A.Size(cameraOff.GetComponent<Image>(), -1, 330);
            cameraOff.SetActive(false);

            GameObject failed = StatusCard(content, "NotSentCard", ThemeRole.Caution, "Not sent", "Something went wrong. Your entries are kept.", 200);
            Button retry = A.PillButton(failed.transform, "RetryButton", "Retry", 32, ThemeRole.ButtonFill, ThemeRole.ButtonText, IconFactory.Sync);
            A.BottomStrip(retry.transform, 18, 92, 24, 24);
            A.Size(failed.GetComponent<Image>(), -1, 310);
            failed.SetActive(false);

            GameObject sendingCard = StatusCard(content, "SendingCard", ThemeRole.SurfaceAlt, "Sending", "Sending...", 200);
            TextMeshProUGUI sendingText = sendingCard.transform.Find("BodyText").GetComponent<TextMeshProUGUI>();
            Button cancelSend = A.PillButton(sendingCard.transform, "CancelButton", "Cancel", 30, ThemeRole.Background, ThemeRole.MainText);
            A.BottomStrip(cancelSend.transform, 18, 88, 24, 24);
            A.Size(sendingCard.GetComponent<Image>(), -1, 300);
            sendingCard.SetActive(false);

            TextMeshProUGUI intro = A.Label(content, "IntroText", "This product is not in GlowUp yet. Send what you can see and an admin will check it.", 30,
                ThemeRole.SecondaryText, FontRole.Body, TextAlignmentOptions.Center, true);
            Fit(intro);

            Heading(content, "BarcodeHeading", "Barcode");
            GameObject barcodeRow = A.Node(content, "BarcodeRow");
            A.Size(barcodeRow.AddComponent<LayoutElement>(), -1, FieldH);
            TMP_InputField barcode = Input(barcodeRow.transform, "BarcodeInput", "Barcode digits");
            A.Fill(barcode.transform, 0, 0, 250, 0);
            barcode.contentType = TMP_InputField.ContentType.IntegerNumber; barcode.characterLimit = 14;
            Button scan = A.PillButton(barcodeRow.transform, "ScanButton", "Scan", 34, ThemeRole.ButtonFill, ThemeRole.ButtonText, IconFactory.Scan);
            A.At(scan.transform, A.MR, Vector2.zero, new Vector2(230, FieldH));
            ((RectTransform)scan.transform).pivot = new Vector2(1f, 0.5f);

            // 4 Dec 2026 (owner): one heading over two boxes did not say which box is which. Each box has its own label now.
            Heading(content, "BrandHeading", "Brand Name");
            TMP_InputField brand = Input(content, "BrandInput", "e.g. BLK Cosmetics");
            brand.characterLimit = 60; A.Size(brand, -1, FieldH);
            Heading(content, "ProductNameHeading", "Product Name");
            TMP_InputField productName = Input(content, "ProductNameInput", "e.g. Cover Matte Foundation");
            productName.characterLimit = 100; A.Size(productName, -1, FieldH);

            Heading(content, "LabelHeading", "Label text");
            GameObject photoRow = A.Node(content, "PhotoRow");
            A.Size(photoRow.AddComponent<LayoutElement>(), -1, 112);
            Button takePhoto = A.PillButton(photoRow.transform, "TakePhotoButton", "Take photo", 32, ThemeRole.Background, ThemeRole.AccentText, IconFactory.CameraIcon);
            A.Share(takePhoto.transform, 0f, 0.5f, 6); A.Outline(takePhoto.transform, ThemeRole.Accent, 112f);
            Button gallery = A.PillButton(photoRow.transform, "ChooseFromGalleryButton", "Choose from gallery", 32, ThemeRole.Background, ThemeRole.AccentText, IconFactory.Document);
            A.Share(gallery.transform, 0.5f, 1f, 6); A.Outline(gallery.transform, ThemeRole.Accent, 112f);
            A.Shrink(A.LabelOf(gallery), 20);
            TMP_InputField ingredients = Input(content, "IngredientTextInput", "Ingredient list, e.g. Aqua, Dimethicone, Parfum ...");
            ingredients.lineType = TMP_InputField.LineType.MultiLineNewline; ingredients.characterLimit = 4000;
            if (ingredients.textComponent != null) ingredients.textComponent.alignment = TextAlignmentOptions.TopLeft;
            A.Size(ingredients, -1, 280);
            TextMeshProUGUI readNote = A.Label(content, "ReadNoteText", "Read on this phone. Check and correct it. The photo is not sent.", 26,
                ThemeRole.SecondaryText, FontRole.Body, TextAlignmentOptions.Center, true);
            Fit(readNote);
            TMP_InputField note = Input(content, "NoteInput", "Note (optional)");
            note.characterLimit = 500; A.Size(note, -1, FieldH);
            TextMeshProUGUI feedback = A.Label(content, "FeedbackText", "", 28, ThemeRole.AccentText, FontRole.Body, TextAlignmentOptions.Center, true);
            Fit(feedback);
            feedback.gameObject.SetActive(false);
            Button send = A.PillButton(content, "ConfirmAndSendButton", "Confirm and send", 38, ThemeRole.ButtonFill, ThemeRole.ButtonText, IconFactory.Check);
            A.Size(send, -1, 124);

            // ---------------- sent ----------------
            GameObject sentPanel = A.Node(card, "SentPanel");
            A.Between(sentPanel.transform, A.HeaderBottom, 30, 30, 30);
            Image sentCard = A.Panel(sentPanel.transform, "SentCard", ThemeRole.Success, 0.16f, 48f);
            A.TopStrip(sentCard.transform, 20, 300, 0, 0);
            Image tick = A.Icon(sentCard.transform, "Tick", IconFactory.Check, 64, ThemeRole.Success);
            A.At(tick.transform, A.TC, new Vector2(0, -30), new Vector2(64, 64));
            TextMeshProUGUI sentTitle = A.Label(sentCard.transform, "TitleText", "Sent for review", 40, ThemeRole.Heading, FontRole.Heading, TextAlignmentOptions.Center);
            A.TopStrip(sentTitle.transform, 106, 60, 30, 30);
            TextMeshProUGUI sentText = A.Label(sentCard.transform, "BodyText", "An admin will check it. The reply appears in Notifications.", 28,
                ThemeRole.MainText, FontRole.Body, TextAlignmentOptions.Top, true);
            A.TopStrip(sentText.transform, 172, 110, 40, 40); A.ShrinkWrapped(sentText, 20);
            GameObject offline = StatusCard(sentPanel.transform, "OfflineCard", ThemeRole.Warning, "No internet", "Your report is kept on this phone and sent when you are online.", 200);
            A.TopStrip(offline.transform, 340, 200, 0, 0);
            offline.SetActive(false);
            Button scanAnother = A.PillButton(sentPanel.transform, "ScanAnotherButton", "Scan another", 36, ThemeRole.ButtonFill, ThemeRole.ButtonText, IconFactory.Scan);
            A.TopStrip(scanAnother.transform, 580, 120, 0, 0);
            Button home = A.PillButton(sentPanel.transform, "HomeButton", "Home", 36, ThemeRole.Background, ThemeRole.AccentText);
            A.TopStrip(home.transform, 724, 120, 0, 0); A.Outline(home.transform, ThemeRole.Accent, 120f);
            sentPanel.SetActive(false);

            // ---------------- camera (barcode or one label photo) ----------------
            GameObject cam = A.Node(card, "CameraPanel");
            A.Between(cam.transform, A.HeaderBottom, 30, 30, 30);
            Image viewport = A.RawPanel(cam.transform, "CameraViewport", new Color32(30, 26, 25, 255), 48f);
            A.Fill(viewport.transform, 0, 300, 0, 0);
            viewport.gameObject.AddComponent<Mask>().showMaskGraphic = true;
            GameObject mirror = A.Node(viewport.transform, "MirrorRoot");
            A.Fill(mirror.transform);
            GameObject displayObject = A.Node(mirror.transform, "CameraDisplay", typeof(RawImage));
            A.Fill(displayObject.transform);
            var display = displayObject.GetComponent<RawImage>();
            display.color = new Color(0, 0, 0, 0); display.raycastTarget = false;
            GameObject frame = A.Node(viewport.transform, "ScanFrame", typeof(Image));
            // the top of the frame sits under the two camera buttons (24 + 92 + 56 + 92 + 26), so they never cover what is read
            A.Fill(frame.transform, 56, 196, 56, FrameTop);
            var frameImage = frame.GetComponent<Image>(); frameImage.sprite = IconFactory.ScanFrame; frameImage.type = Image.Type.Sliced; frameImage.preserveAspect = false;
            frameImage.color = Color.white; frameImage.raycastTarget = false;
            Image hintBack = A.RawPanel(viewport.transform, "HintBackdrop", new Color(0, 0, 0, 0.5f), 60f);
            A.BottomStrip(hintBack.transform, 46, 104, 56, 56); hintBack.raycastTarget = false;
            TextMeshProUGUI hint = A.RawLabel(hintBack.transform, "HintText", "Hold the barcode inside the frame", 30, Color.white, FontRole.Label, TextAlignmentOptions.Center, true);
            A.Fill(hint.transform, 34, 6, 34, 6);
            // ---- camera controls (4 Dec 2026, owner): a column on the upper right of the picture. They change the real camera:
            // auto focus (ScanFocusAssistant: on = the camera focuses by itself, off = it holds the focus) and auto brightness
            // (CameraExposureControl: the camera's exposure lock). A tap on the picture focuses there (the ring shows where) and,
            // with auto brightness on, measures the light there too. A button is hidden when the camera cannot do it.
            Image focusRing = A.RawIcon(viewport.transform, "FocusRing", IconFactory.RingThin, 170, new Color(1f, 0.86f, 0.5f, 1f));
            focusRing.raycastTarget = false;
            A.At(focusRing.transform, A.MC, Vector2.zero, new Vector2(170, 170));
            focusRing.gameObject.SetActive(false);

            GameObject focusHelper = A.Node(viewport.transform, "FocusAssistant", typeof(ScanFocusAssistant));
            A.Fill(focusHelper.transform);
            Button focusButton = SmartScanSceneBuilder.CameraButton(focusHelper.transform, "AutoFocusButton", IconFactory.FocusAuto, out Image focusIcon);
            A.At(focusButton.transform, A.TR, new Vector2(-24, -24), new Vector2(92, 92));
            CanvasGroup focusNote = ControlNote(focusHelper.transform, "FocusNote", 34, out TextMeshProUGUI focusNoteText);

            GameObject lightHelper = A.Node(viewport.transform, "ExposureControl", typeof(CameraExposureControl));
            A.Fill(lightHelper.transform);
            Button lightButton = SmartScanSceneBuilder.CameraButton(lightHelper.transform, "AutoBrightnessButton", IconFactory.Exposure, out Image lightIcon);
            A.At(lightButton.transform, A.TR, new Vector2(-24, -24 - ControlStep), new Vector2(92, 92));
            CanvasGroup lightNote = ControlNote(lightHelper.transform, "BrightnessNote", 34 + ControlStep, out TextMeshProUGUI lightNoteText);

            Button shutter = A.PillButton(cam.transform, "TakePhotoButton", "Take photo", 36, ThemeRole.ButtonFill, ThemeRole.ButtonText, IconFactory.CameraIcon);
            A.BottomStrip(shutter.transform, 150, 120, 0, 0);
            Button camCancel = A.PillButton(cam.transform, "CancelButton", "Cancel", 34, ThemeRole.SurfaceAlt, ThemeRole.MainText);
            A.BottomStrip(camCancel.transform, 10, 112, 0, 0);
            cam.SetActive(false);

            var confirm = ConfirmPopup(s, "DiscardPanel");

            var c = A.Controller<SendForReviewController>("SendForReviewController");
            var camera = SceneBuilderCore.Ensure<CameraFeedController>(c.gameObject);
            A.Set(camera, "display", display); A.Set(camera, "viewport", viewport.rectTransform); A.Set(camera, "mirrorRoot", mirror.transform);
            A.Set(camera, "useFrontCamera", false);
            A.Set(camera, "focusRing", focusRing.rectTransform);
            A.Set(camera, "tapToFocus", true); A.Set(camera, "tapLocksFocus", false);

            var focusAssistant = focusHelper.GetComponent<ScanFocusAssistant>();
            A.Set(focusAssistant, "cameraFeed", camera);
            A.Set(focusAssistant, "lockButton", focusButton); A.Set(focusAssistant, "lockIcon", focusIcon);
            // here the button reads "auto focus": bright when the camera focuses by itself, dim when the focus is held
            A.Set(focusAssistant, "lockedSprite", IconFactory.FocusHeld); A.Set(focusAssistant, "freeSprite", IconFactory.FocusAuto);
            A.Set(focusAssistant, "iconAlphaWhenFree", 1f);
            A.Set(focusAssistant, "lockBackground", focusButton.targetGraphic);
            A.Set(focusAssistant, "backgroundWhenLocked", new Color(0f, 0f, 0f, 0.5f));
            A.Set(focusAssistant, "backgroundWhenFree", (Color)new Color32(226, 184, 96, 235));
            A.Set(focusAssistant, "lockByItself", false);
            A.Set(focusAssistant, "note", focusNote); A.Set(focusAssistant, "noteText", focusNoteText);
            A.Set(focusAssistant, "lockedNote", "Auto focus off: the focus is held. Tap the picture to move it.");
            A.Set(focusAssistant, "lockedByItselfNote", "Auto focus off: the focus is held");
            A.Set(focusAssistant, "releasedNote", "Auto focus on");

            var exposure = lightHelper.GetComponent<CameraExposureControl>();
            A.Set(exposure, "cameraFeed", camera);
            A.Set(exposure, "button", lightButton); A.Set(exposure, "icon", lightIcon); A.Set(exposure, "background", lightButton.targetGraphic);
            A.Set(exposure, "note", lightNote); A.Set(exposure, "noteText", lightNoteText);

            A.Set(c, "backButton", s.back); A.Set(c, "formPanel", form); A.Set(c, "formScroll", scroll);
            A.Set(c, "barcodeInput", barcode); A.Set(c, "brandInput", brand); A.Set(c, "nameInput", productName);
            A.Set(c, "ingredientInput", ingredients); A.Set(c, "noteInput", note);
            A.Set(c, "scanButton", scan); A.Set(c, "takePhotoButton", takePhoto); A.Set(c, "galleryButton", gallery);
            A.Set(c, "sendButton", send); A.Set(c, "sendLabel", A.LabelOf(send)); A.Set(c, "feedbackText", feedback);
            A.Set(c, "cameraOffCard", cameraOff); A.Set(c, "openSettingsButton", openSettings); A.Set(c, "cameraOffGalleryButton", offGallery);
            A.Set(c, "offlineCard", offline); A.Set(c, "failedCard", failed); A.Set(c, "retryButton", retry);
            A.Set(c, "sendingCard", sendingCard); A.Set(c, "sendingText", sendingText); A.Set(c, "cancelSendButton", cancelSend);
            A.Set(c, "cameraPanel", cam); A.Set(c, "cameraFeed", camera); A.Set(c, "scanFrame", (RectTransform)frame.transform);
            A.Set(c, "cameraHint", hint); A.Set(c, "shutterButton", shutter); A.Set(c, "cameraCancelButton", camCancel);
            A.Set(c, "sentPanel", sentPanel); A.Set(c, "sentText", sentText); A.Set(c, "scanAnotherButton", scanAnother); A.Set(c, "homeButton", home);
            A.Set(c, "confirmDialog", confirm);
            A.Finish(s);
            Debug.Log("[GlowUp] SendForReviewScene built. Form, camera panel, Sent panel and the discard dialog are scene objects; words are on SendForReviewController.");
        }

        const float ControlStep = 148;          // 92 button + 56 gap, as on the AI Smart Scan camera
        const float FrameTop = 24 + 92 + 56 + 92 + 26;

        /// <summary>The short line left of a camera button that says what the button did (hidden until then).</summary>
        static CanvasGroup ControlNote(Transform parent, string name, float fromTop, out TextMeshProUGUI text)
        {
            Image back = A.RawPanel(parent, name, new Color(0, 0, 0, 0.72f), 40f);
            back.raycastTarget = false;
            A.At(back.transform, A.TR, new Vector2(-140, -fromTop), new Vector2(560, 72));
            text = A.RawLabel(back.transform, "NoteText", "", 26, Color.white, FontRole.Label, TextAlignmentOptions.Center, true);
            A.Fill(text.transform, 22, 6, 22, 6);
            A.ShrinkWrapped(text, 18);
            CanvasGroup group = SceneBuilderCore.Ensure<CanvasGroup>(back.gameObject);
            group.blocksRaycasts = false; group.interactable = false;
            back.gameObject.SetActive(false);
            return group;
        }

        static void Heading(Transform parent, string name, string text)
        {
            TextMeshProUGUI t = A.Label(parent, name, text, 32, ThemeRole.MainText, FontRole.Label);
            A.Size(t, -1, 52);
        }

        static TMP_InputField Input(Transform parent, string name, string placeholder)
        {
            TMP_InputField f = SceneBuilderCore.MakeInput(parent, name, placeholder, A.TC, Vector2.zero, new Vector2(860, FieldH));
            Kit.StyleInput(f, placeholder, ThemeRole.InputBackground);
            f.text = "";
            return f;
        }

        /// <summary>A rounded message card: a bold title and one line under it. Height is set by the caller.</summary>
        static GameObject StatusCard(Transform parent, string name, ThemeRole tint, string title, string body, float height)
        {
            Image back = A.Panel(parent, name, tint, tint == ThemeRole.SurfaceAlt ? 1f : 0.18f, 40f);
            A.Size(back, -1, height);
            TextMeshProUGUI t = A.Label(back.transform, "TitleText", title, 32, ThemeRole.Heading, FontRole.Heading, TextAlignmentOptions.TopLeft);
            A.TopStrip(t.transform, 22, 48, 30, 30);
            TextMeshProUGUI b = A.Label(back.transform, "BodyText", body, 28, ThemeRole.MainText, FontRole.Body, TextAlignmentOptions.TopLeft, true);
            A.TopStrip(b.transform, 76, 96, 30, 30); A.ShrinkWrapped(b, 20);
            return back.gameObject;
        }

        static void Fit(TextMeshProUGUI t)
        {
            var f = SceneBuilderCore.Ensure<ContentSizeFitter>(t.gameObject);
            f.horizontalFit = ContentSizeFitter.FitMode.Unconstrained; f.verticalFit = ContentSizeFitter.FitMode.PreferredSize;
        }

        static GlowUp.AppSettings.ConfirmDialog ConfirmPopup(A.AppScreen s, string name)
        {
            A.AppPopup p = A.Overlay(s, name, "Discard this report?");
            A.At(p.box, A.MC, new Vector2(0, 60), new Vector2(900, 560));
            TextMeshProUGUI message = A.Label(p.box, "MessageText", "", 31, ThemeRole.MainText, FontRole.Body, TextAlignmentOptions.TopLeft, true);
            A.Fill(message.transform, 48, 190, 48, 130);
            A.ShrinkWrapped(message, 24);
            Button cancel = A.PillButton(p.box, "CancelButton", "Keep editing", 34, ThemeRole.SurfaceAlt, ThemeRole.MainText);
            A.BottomStrip(cancel.transform, 44, 108, 48, 462);
            Button ok = A.PillButton(p.box, "ConfirmButton", "Discard", 34, ThemeRole.ButtonFill, ThemeRole.ButtonText);
            A.BottomStrip(ok.transform, 44, 108, 462, 48);
            Object.DestroyImmediate(ok.GetComponent<ThemedGraphic>());                      // ConfirmDialog paints this button itself
            Object.DestroyImmediate(A.LabelOf(ok).GetComponent<ThemedGraphic>());
            var dialog = A.Controller<GlowUp.AppSettings.ConfirmDialog>(name + "Dialog");
            A.Set(dialog, "panel", p.panel); A.Set(dialog, "titleText", p.title); A.Set(dialog, "messageText", message);
            A.Set(dialog, "confirmButton", ok); A.Set(dialog, "confirmLabel", A.LabelOf(ok));
            A.Set(dialog, "cancelButton", cancel); A.Set(dialog, "cancelLabel", A.LabelOf(cancel));
            return dialog;
        }
    }
}
