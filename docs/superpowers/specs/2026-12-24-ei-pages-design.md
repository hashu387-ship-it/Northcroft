# EI pages

Approved by Hassan on 24 December 2026. Every EI gets a page of its own, like a profile: where it
stands, its people, its folders, its group chat and its history.

## Why
The files for one EI are spread over tasks, chats and project folders today, and nobody can say for
certain what was sent. One page per EI puts the work, the talk and the proof of what went in together.

## What he decided
- Files live in the connected Google Drive. An EI can also hold OneDrive links.
- Files are added through the app. The app can't see files dropped straight into Drive, and he accepted that.
- Folders: EI documents (what was received), Working, Submitted.
- "It was submitted today" asks which Working files went in and copies them to Submitted with the date.
  After that only the project's leader, Hassan or Fawaz can remove them.
- The whole team can open the files. The people on the EI, the leader, Hassan and Fawaz add and move them.
- Group chat: the people on the EI and Hassan. It follows the people, and shows in the Chat list only
  once somebody has written.
- Tapping an EI anywhere opens the page. The small sheet goes.
- Files already in the app for EI-210, EI-246 and EI-274: show him the list first. Not moved in this build.

## Not doing
Reading the whole Drive, folders inside the three folders beyond what an added folder brings, moving
old files, changing who can see amounts.

## How it is stored
- EI documents and Working: `attachments.ei_folder` ('docs' or 'work'). Submitted: the revision the log
  already has (`vo_round` with `vo_side = 'sent'`), so the full log shows the same files. ECJV's reply files
  (`vo_side = 'assessment'`) show in Submitted under their own heading.
- `attachments.copied_from`: the Working file a Submitted one was copied from. Only the server sets it.
- One rule for adding, in a trigger that reads the uploader, because Drive uploads come in as the service.
- `ei_drive_folders`: the Drive folder ids per EI. Made when needed; the first one written wins.
- `conversations.variation_id`: one chat per EI. Members follow `variations.owners` without messages.

## Rules that are easy to get wrong
- Undo (or opening a submission again) takes the copies back first, otherwise the log keeps the revision.
  Allowed on the same day to whoever marked it, and to planners at any time.
- Marking an EI submitted never depends on Google. If a copy fails, the page says which and offers it again.
- An edited copy of a Submitted file is saved as the next version of its Working original.
- An EI marked submitted in Excel or on the Submissions page has no files: the page offers "Choose what was sent".
- The Drive function answers uploads that don't name an EI folder as before; a file on an EI goes in the EI's own folder.

## Approaches looked at
1. A folder label on the files the EI already has, Submitted being the log's own revision. Chosen: one truth for the
   page and the full log.
2. Real folders in the project's Files tab for each EI. Rejected: Submitted could not be protected, and the
   log would not know what was sent.
3. Links to Drive folders only. Rejected: no previews, no history, nothing copied on submission.
