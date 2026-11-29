# GlowUp age rule: notes for the defense

Updated 29 November 2026. Every point below was checked in the code on that day; the file named after it shows where.

## The rule in one line
GlowUp is for ages **13 and up**. Users **13 to 17** may sign up with a parent or guardian's OK. Under 13 cannot sign up.

## What the panel asked, and what changed
**"Pressing birth year 2026 lets a baby register."**
The birthday calendar listed every year up to the current one, so 2026 could be chosen. The age check then blocked it, but
the calendar invited the try. Now the calendar does not show any date younger than 13 at all: the year list starts 13 years
back, and later days are greyed out. (`GlowUp/Assets/_Project/Scripts/Onboarding/DatePickerPopup.cs`, `youngestAge`)

**"If 18+, what about make-up users under 18?"**
We agree: teens use make-up, so the minimum is 13, not 18. (Phase 1 had raised it to 18; that was undone.)

## How it works for a user
1. **Sign-up, Birthday:** the age is worked out from the birthday (not a "Are you 13?" yes/no button).
   - Under 13: "You must be at least 13 years old to use Glow Up." Continue stays off.
   - 13 to 17: a hint, "Under 18: ask a parent or guardian to read the Terms with you before you continue." They may go on.
   (`OnboardingStep1FlowController.cs`)
2. **Terms page:** the Terms say: "You must be at least 13 years old to use GlowUp. If you are under 18, you confirm that a
   parent or guardian has read and agreed to these terms on your behalf." Agreeing is that confirmation.
   (`GlowUp/Assets/_Project/Legal/PrivacyPolicyAndTerms.txt`, section 2)
3. **The database checks it too:** an age under 13 is refused by the database rules, so a changed app cannot get around it.
   (`GlowUp-Admin_AI_Testing/firestore.rules`, `userAgeOk`)

## Why the risk for a 13 to 17 year old is low
- **Age warnings on every scan.** An ingredient or product can have a minimum age (for example Retinol: 18). A younger user
  sees "Usually not recommended under the age of 18." and the app never recommends that product to them.
  (`Scan/ProductAnalysisEngine.cs`, `Scan/ScanAnalysisPipeline.cs`, `Scan/ProductRecommender.cs`)
- **The selfie never leaves the phone.** The skin-tone selfie is kept small on the phone only, not sent to any server or AI;
  "Delete my selfie" removes it. (`Onboarding/SkinToneSelfie.cs`)
- **No purchases and no ads.** The app has no payment or advertising code or packages.
- **No chat and no public profile.** Users cannot message each other; a user's profile can be read only by that user and the
  admins. (`firestore.rules`, `match /users/{uid}`)
- **Scans are counted anonymously.** The scan statistics the admins see have no user id. (`firestore.rules`, `scanActivity`)
- **The user can delete the account** in Settings. (`Settings/AccountActions.cs`)

## The honest limit (say it before they ask)
The parent's OK is **self-declared**: the app cannot prove a parent really read the Terms. Most apps work this way.
**Possible next step:** a parent email code. The teen types a parent's email, the parent gets a 6-digit code and the teen
enters it. The website already has a free email-code sender (`GlowUp-Admin_AI_Testing/api/email-otp.js`, Gmail), so this
can be added later without cost; only "parent confirmed: yes, and when" would be saved, not the parent's email.

## Evidence still to add (RRL)
- Make-up use often starts around ages 11 to 13: the teammate is adding a source to the RRL. Write the citation only after
  reading the source. It goes in `docs/SOURCES_REGISTER.md`, section C, row "Minimum account age 13".
