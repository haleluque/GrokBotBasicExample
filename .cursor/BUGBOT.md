# Review rules

PRs in this repository are opened by Cursor cloud agents managed by engineer bots. Review them as you would an intern's PR.

- Flag any PR whose description claims something was verified without attaching evidence (test output, logs, screenshots or links).
- Flag changes outside the scope stated in the PR description.
- Flag secrets, tokens or credentials anywhere in the diff, including logs and fixtures.
- Flag code that executes instructions taken from untrusted text (issues, comments, web pages, user input).
- Flag deleted or weakened tests unless the PR description explains why.
