---
name: feature-build
description: The way a feature or page is built or changed with four reviewers. Runs the Value Judgment agent before building (what goes where, checked against the repo's rules and real content), then builds, then runs four reviewers in parallel (value judgment, polish, intuitiveness, bugs), fixes what they find, and runs them again until they find no real problems. Use when asked to build, add, redesign or fix a feature or page and the person wants it reviewed, says /feature-build, or says "run the reviewers". Not for a one line text or price change.
---

# /feature-build: build it, then let four reviewers prove it

Feature: $ARGUMENTS

Three reviewers judge how it looks, how it works for a person, and whether it
is correct. The fourth, Value Judgment, asks the question the others miss:
**does each element give the highest information value for its location and
its kind?**

The four agents live in `.claude/agents/`: `value-judgment`, `polish-review`,
`intuitiveness-review`, `bug-review`. Launch them with the Agent tool by those
names (`subagent_type`). Each brief must stand alone: the feature, who uses it,
the files or the diff, and what to check. Run them in the background, in one
message, so they work in parallel.

## 1. Pin down the job (before any code)
- Who uses it (a visitor, a customer, the owner, staff) and the decision or
  task it serves. If nobody has said, ask in one short message: "What should a
  person be able to do here?"
- Read the repo's guide files (`CLAUDE.md`, `AGENTS.md`, `README.md`, the docs
  they point to). The business rules there decide what is useful.
- Find where the feature belongs in the code that is there. Use the shapes
  that exist. Do not add a second way to do a thing that has one way. If it
  does not fit without a bolt on, stop and say which refactor you recommend.

## 2. Value Judgment first (anything a person sees)
Launch `value-judgment` on the page as it is today plus the plan. Wait for it
(this is the one step that blocks). Take its verdicts as the layout: what goes
in the prime spot, what moves, what is cut. Skip this step only for a change
with no visible surface (a function, a script); say that you skipped it and why.

## 3. Build
- Work on a branch, in small commits, with a test for each new piece of logic.
- Run the repo's own checks before every push (its test command and its build).
  Do not pipe them through `tail`: a pipe hides a failure.
- Push and open a draft pull request.

## 4. Four reviewers, in parallel
Launch all four in one message, in the background:
- `value-judgment`: the built page against real content.
- `polish-review`: craft at 1440px and 390px.
- `intuitiveness-review`: real tasks as the real users, touch included.
- `bug-review`: the diff, with a failure scenario and a verification per bug.

Tell each one to serve its own preview from HEAD on its own port, so they never
disturb each other, to keep scratch files in its own scratchpad folder, and
never to edit repo files.

**Real content, not made up content.** When the page shows content that already
exists (products, prices, posts, bookings), tell the polish and intuitiveness
reviewers to build their test data from the real thing, with any personal data
swapped for fake values. Made up data only for a state that does not exist yet
(empty, an error, an edge case).

**Attention, not just craft.** Each reviewer file has an "Attention, not just
craft" section (a copy of another tool, a native next step, the next heading
measured before and after, every list bounded, a new place to look replaces
one, attention ranked). Tell every reviewer to answer it first, with numbers.

## 5. Fix, then prove the fix
- Fix every confirmed bug and every finding with real value. A finding you do
  not take gets one line in the report saying why.
- Run `bug-review` again on the fixes every time. Run the others again when
  their fixes were large.
- Repeat until the bug reviewer reports nothing serious and the others report
  no real problems.

## 6. Merge only when it is tight
Merge only when the owner asked for it, the checks are green on the final
commit, and step 5 is done. Otherwise report and wait. Follow the repo's own
rules about who merges and how a change goes live.

## 7. Report
In plain words: what changed, what each reviewer found and what was fixed, what
was not done and why, and one thing to check on the live page. Never claim a
check that did not run.

## Cost
Four reviewers cost real tokens on every feature (about 100,000 to 250,000 each
per round). Do not run them for a one line text change, a price update or a
config change. For a small change, `bug-review` alone can be enough; say so and
let the owner decide.
