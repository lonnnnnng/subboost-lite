// long: 容差为轻微延迟抖动提供缓冲，设为 0 时由最快节点立即接管。
export const DEFAULT_TEST_TOLERANCE_MS = 50;

// long: 未选中时继续探测可让自动组保持新鲜状态，用户可开启懒检测减少后台请求。
export const DEFAULT_TEST_LAZY = false;

export const MAX_TEST_TOLERANCE_MS = 10_000;
