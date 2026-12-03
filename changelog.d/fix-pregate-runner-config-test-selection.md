### Fixed

- pregate now treats package.json scripts, Makefile recipes and workflow `run:` steps that directly invoke a test as test-selection edges. Editing such a runner configuration runs the invoked test, and deleting that test stays fail-closed unless explicit `dependencies` coverage validates the stale entry (#3537).
