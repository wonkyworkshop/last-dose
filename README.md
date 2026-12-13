# Last Dose

Last Dose records the medicines that you take. It records the time and quantity
of each dose. You can enter rules from a medicine label. The app then calculates
the next time that meets those rules. This result does not tell you that a dose
is safe. Follow the label or ask your prescriber.

## Start the app

Use Node.js 24 or a later version. Install npm. Run these commands:

```sh
npm ci
npm run dev
```

Open the address that the command shows. To check the app, run these commands:

```sh
npm test
npm run build
```

To run browser tests, install Chromium and build the app first:

```sh
npx playwright install chromium
npm run build
npm run test:e2e
```

## Record a dose

1. Go to Today. Select Add medicine.
2. Enter the name, usual quantity, and unit. You can also enter the strength.
3. After you take a dose, select Taken now. To record a past dose, select Log
   earlier.
4. Check the time and quantity. Save the entry.

Go to Timeline to change or delete an entry. Select Undo to cancel your last
change. Undo is available until you make another change or reload the page.

## Check the next time

Select Edit for a medicine. Enter only limits from its label or your prescriber.
You can enter a minimum time between doses. You can also enter a time period
with a maximum number of doses or a maximum quantity. Confirm the rules after
you check them.

The app uses only the doses that you recorded for that medicine. It does not
combine data from different medicines. It does not change units or check drug
interactions. The time period uses elapsed hours. It does not start again at
midnight. If the time or quantity of a dose is not known, the app might not
show an exact next time.

**WARNING:** The calculated time is not medical advice. The app cannot tell
you if a dose is safe. Follow your label or ask your prescriber.

## Use a course

Go to Medicines. Select Add course. Enter the start date, daily times, and
number of doses that you must take. A planned time is not a taken dose.

On Today, select Record taken after you take a course dose. You can also link
a Taken now entry to a course. The app records the time that you took the dose.
It does not use the planned time as the dose time.

If you did not take a dose at a past planned time, select Mark missed. The app
adds one planned time at the end of the course. A missed time does not reduce
the number of doses to take. Only doses that you record as taken count toward
the total. You can change or delete a course before you record a taken or
missed dose.

**WARNING:** Ask your prescriber what to do if you miss a dose. Do not take
two doses together unless your prescriber tells you to do this.

## Save your data

The app saves your log in this browser. It uses `localStorage` with the key
`last-dose:v1`. It does not send your medicine data to a server. It does not
send the log to other devices. A person who uses this browser can read the
log. The app does not encrypt it.

Go to Settings & About. Select Export JSON backup to save a copy. Keep the
file private. Restore JSON backup replaces the current log with data from the
file. Save a copy of the current log before you restore another file.

This v1 data format cannot read the old format with shared limits or planned
entries. If the app finds that format, it will not replace it. Use Export raw
stored data to save a copy.

## Put the app on a server

Run `npm run build`. Put all files in `dist/` on a static HTTP server. Use
HTTPS unless you use localhost. The app needs HTTPS to make entry IDs. The
files use relative paths, so you can put the app in a subdirectory.

You can also build and run the Docker image:

```sh
docker build -t last-dose .
docker run --rm -p 127.0.0.1:18080:8080 last-dose
```

Open `http://localhost:18080`. The container serves only static files. It does
not store your log. The browser stores the log for the site address that you
use. Save a JSON copy before you change that address or use another browser.
If you make the app available on a network, put it behind HTTPS.

## Test and publish a release

GitHub and Forgejo each run tests and build the app on a branch push or a pull
request. GitHub also starts the test image and checks the web page. Forgejo
uses Kaniko to build a test image without a registry push.

Before you make a release, set the same version in `package.json` and
`package-lock.json`. Add a dated section for that version in `CHANGELOG.md`.
Then push a tag such as `v0.1.0`. Both release workflows check the tag, run
tests, build an image, publish it, and create release notes.

GitHub publishes the image to `ghcr.io/<owner>/<repository>`. It uses the
workflow token. Give the workflow permission to write packages and releases.
You can make the package public in GitHub package settings if you want others
to pull it without a token.

Forgejo publishes the image to its package registry. Add an Actions secret
named `WORKFLOW_TOKEN`. Give that token permission to write packages and
repository releases. Do not put the token in a file.

Stable tags also publish `latest`, the major version, and the major and minor
version. A test release tag such as `v0.2.0-rc.1` publishes only its exact
version. The release notes show the image name and a run command.

Settings & About shows the app version, source commit, build hash, build time,
and data format. A local build can show `unknown` for the commit if Git data
is not available. Release images get the commit from the workflow.

## Publish the public page

The file `hosted-pages/index.html` is a public information page. It does not
run the tracker. It does not collect or save medicine data.

On GitHub, open **Settings → Pages** for this repository. Set **Build and
deployment → Source** to **GitHub Actions**. Push changes to `hosted-pages/`
on `main` to publish the page. You can also start the **Deploy public site**
workflow manually. The workflow uploads only `hosted-pages/`. It does not
upload the app or your browser data.

## Licenses

The app uses the MIT License. Read `LICENSE`. In Settings & About, select
View notices to read the third-party licenses. You can also read
`public/THIRD_PARTY_NOTICES.txt`. The legal license text is unchanged.
