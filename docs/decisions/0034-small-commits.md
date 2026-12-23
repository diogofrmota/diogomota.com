# 0034 — Small commits

**Decided:** 2026-12-23.

**Why:** a commit changed 153 files at once. When something in one like that is wrong, it can't be found by looking or undone on its own: going back takes everything else with it.

**What it is:** one commit is one change that can be said in one line and undone by itself, with its tests, its migration and its line in the changelog. If the line needs an "and", it is two commits. Renaming or moving files is a commit of its own, without other changes in it.

Push when a change is done, rather than gathering a week of them: each push is a deploy and a version, so a problem points at one change. Several commits that need each other are pushed together, each one passing the checks.

**Costs:** more deploys, each a few seconds of errors on the site. Work done by several agents at once has to be split into commits afterwards.
