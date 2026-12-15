/** Fixed ids so integration tests can scope to a known workspace. */
export const TEST_WORKSPACE_ID = "00000000-0000-4000-8000-000000000001";
export const OTHER_WORKSPACE_ID = "00000000-0000-4000-8000-000000000002";

/** Suites that replace a workspace's data each get their own, because test files run in parallel. */
export const IMPORT_JOB_WORKSPACE_ID = "00000000-0000-4000-8000-000000000003";
export const IMPORT_API_WORKSPACE_ID = "00000000-0000-4000-8000-000000000004";
export const EVAL_WORKSPACE_ID = "00000000-0000-4000-8000-000000000005";
