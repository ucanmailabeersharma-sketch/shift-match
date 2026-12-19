# Shift Match

**For student clubs that need volunteers: post the shifts, see which spots are still open, and find the shift that fits your free time.**

- **Live link:** https://ucanmailabeersharma-sketch.github.io/shift-match/

![The home page: Bruegel's The Harvesters fills the screen, with the words "Many hands, one sheet."](screenshots/home.jpg)

![The page for posting an event, on a glass panel over the painting](screenshots/post-an-event.jpg)

## Try it

1. Open the link and choose **Try the demo sheet**.
2. Choose **Open a second tab**, and put the two windows side by side.
3. Under **When are you free?**, enter 10:00 AM to 12:30 PM and choose **Find my shift**. Sign up for the best match with a made-up first name.
4. Watch the other window. Your name appears and the count goes up without a reload.

Then choose **Add or change shifts** to see the organizer's side: add, edit or delete a shift, or take a name off.

## What it does

- **Shows the whole day.** Each shift sits at its own time on a day line, with one block per spot: blue is taken, gold is open. Say when you're free and that time is shaded on every row.
- **Matches people to shifts.** Say when you're free, and it offers the open shifts that fit, starting with the one that needs the most people.
- **Won't book you twice.** If a shift overlaps one you already have, it tells you which one. Back-to-back shifts are fine.
- **Asks members for a first name only.** No account, email or phone number.

## Who it's for

Student clubs that run volunteer events. The first one in mind is Forsyth Connect, a student-run club that helps senior citizens in Forsyth County, Georgia, and is planning a workshop at a senior home.

Forsyth Connect has no system for event sign-ups yet. Shift Match is meant to be its first one.

[To fill in before publishing: whether any real members have tried this, and what changed because of it. Nothing here claims that yet.]

**New design, 2026-12-19:** the sheet and forms were checked in a real browser at phone and laptop size, in light and dark, including matching, signing up and the clash warning. On the home page the painting fills the screen and its people move. It was checked on five screen sizes at 60 frames a second on one laptop, with a still version for short screens and people who ask for less motion, and a version for devices that can't run the movement.

## Where it stands (2026-12-19)

| Part | Status |
| --- | --- |
| Posting an event, adding shifts, signing up, live updates between two tabs | Checked in a real browser on 2026-12-15, on the first build. Passes automated tests |
| Find my shift, the clash check, editing and deleting shifts, removing names, closed events | Each checked in a real browser between 2026-12-15 and 2026-12-19. Passes automated tests |
| The home page inside the painting | Checked in one desktop browser on 2026-12-19, in windows from 278 to 1920 pixels wide, at 60 frames a second. **Not tried on a real phone yet** |
| The glass pages for posting an event, and words that move under the mouse | Checked in one desktop browser on 2026-12-19, at laptop and phone width, by posting a test event from start to finish |
| The sliding selectors, and the light and dark looks | Clicked, dragged and moved with the arrow keys in one desktop browser on 2026-12-19 |
| Sharing between phones (Firebase) and the shared demo | Written, but **never run against a real Firebase project**. It's off, so for now each sheet stays in one browser |
| `firestore.rules` | A draft. **Never run** |

### Not done

- Events can't be edited or deleted, only their shifts.
- If an organizer moves a shift to a new time, people already on it aren't checked for clashes again.
- A member who clears their browser data or switches browsers can't take their old name off. The organizer can.
- In shared mode, someone who signs up and then signs in with Google counts as a new person, so they can't take off the earlier name themselves.
- A shift has to start and end on the same day.

### What the database rules can't stop

The app checks these, but someone who changes the app's code in their own browser could get around them:

- One person holding two shifts at the same time
- Signing up after the event's date
- Two people with the same name on one shift
- Typing a last name or a rude name. The organizer can remove it

Also, one person with two browsers counts as two people, and anyone who gets the link can read the names on that sheet.

## Privacy

First names only. The app refuses digits, @ signs and full last names. Right now nothing leaves the browser. The demo event and everyone on it are made up.

## Run it on your computer

It needs a local web server, because browsers don't load JavaScript modules from a double-clicked file. From this folder:

```
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Test it

Needs Node.js 20 or newer. There is nothing to install.

```
node --test
```

| File | What it checks |
| --- | --- |
| `tests/logic.test.js` | Every rule: times, coverage, overlaps, matching, sign-ups, form checks |
| `tests/store-local.test.js` | Saving in the browser, two tabs hearing each other, who may change what |
| `tests/store-firebase.test.js` | The Firebase code, against a pretend Firebase |
| `tests/app.test.js` | The whole page in a pretend browser |
| `tests/contrast.test.js` | Text contrast in both themes (WCAG AA), and for the words on paper tags, gold buttons, glass panels and fields, and the sheet's painted title |
| `tests/stage.test.js` | The home page's camera: the painting always fills the screen, one set of words shows at a time, the falling pear stays in view, every paper tag has its place, and the painting ends up whole inside its frame |
| `tests/hover.test.js` | The words that move under the mouse: they follow, settle, and are only cut apart once |
| `tests/slider.test.js` | The sliding selectors: where the thumb goes, and that each one is a labeled group of radio buttons |
| `tests/threads.test.js` | The strings on the home page: they bend, settle, and never fly apart |
| `tests/static.test.js` | JavaScript parses, every input has a label, nothing loads from other sites |

## Turn on the shared database

Abeer does these steps with his own Google account. Stay on the free Spark plan; it doesn't need a card.

1. Go to the [Firebase console](https://console.firebase.google.com), read the terms, and add a project. Don't add billing.
2. On the project's overview page, choose the **Web** icon, give the app a nickname and register it. Keep the `firebaseConfig` it shows you.
3. Create a **Firestore** database in **production mode**. Never use test mode, because it lets anyone change anything.
4. Open Firestore's **Rules** tab, replace what's there with all of `firestore.rules`, and publish.
5. Under **Authentication**, **Sign-in method**, turn on two providers:
   - **Google**, for organizers
   - **Anonymous**, so members can sign up without an account
6. Under **Authentication**, **Settings**, **Authorized domains**, add your GitHub Pages domain, like `yourname.github.io`. Add `localhost` while you test, and remove it afterwards.
7. In `firebase-config.js`, replace the `null` after `firebaseConfig` with your config. It's safe to publish; the rules are what protect the data.
8. Test it before sharing a link. Use two different browsers, or one normal and one private window:
   - Post an event in browser A and sign in with Google. Add a shift with 1 spot.
   - Open the link in browser B. The shift should be there.
   - Sign up in B. A should show the name without a reload.
   - In a third browser, try to sign up for the full shift. It should be refused.
   - Take the name off in B. A should show the spot open again.
   - In B, open the link with `/edit` on the end. There should be no form and no Edit, Delete or Remove buttons.
   - In A, edit the shift, remove a name and delete the shift. B should show each change.
9. When all of that works, set up the shared demo. The steps are in `firebase-config.js`, next to `sharedDemoId`.

## Credits

- The painting on the home page is *The Harvesters* by Pieter Bruegel the Elder, 1565, from [The Metropolitan Museum of Art](https://www.metmuseum.org/art/collection/search/435809), which lists it as public domain. The three files in `art/` are resized copies of the museum's photo. The movement was added for this project, in `painting.js`.
- The look is in the spirit of [pear.no](https://pear.no). None of its art, words, logo, fonts or code are used.
- No other libraries, fonts or images from anyone else are in this folder. The icon was drawn for this project.
- Shared mode loads the Firebase JavaScript SDK 13.5.1 from Google. Local mode doesn't load it.
- The code was written with AI. See [AI-USE.md](AI-USE.md).

Built for Syntax Hacks 2026 (2026-12-14 to 2027-01-17).
