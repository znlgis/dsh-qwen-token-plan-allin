/**
 * @dsh-gis/dsh-qwen-token-plan-allin — Web Client (zero-build, hand-written React.createElement).
 *
 * Registers:
 *   - plugins.bundle.config (key = package name): the full control panel.
 *   - conversation.input.right (fallback left, then dock): a lightweight badge + summary popover.
 *
 * The client talks only to its own same-origin prefix route `/qwen-token-plan-allin/*` and only
 * receives masks/status from the Host — never a key value. React comes from the shared module
 * table via require("react"); every style rule and registration is owned by ctx.effect.
 */
window.__ModuleLoader__.load({
  id: "@dsh-gis/dsh-qwen-token-plan-allin",
  factory: function (require) {
    "use strict";
    var React = require("react");

    var PACKAGE_NAME = "@dsh-gis/dsh-qwen-token-plan-allin";
    var STYLE_ID = "dsh-qwen-token-plan-allin.css";
    var SLOT_ID = "qwen-token-plan-allin";
    var BASE = "/qwen-token-plan-allin";
    var POLL_MS = 20000;
    var REQUEST_TIMEOUT_MS = 20000;
    var REFRESH_TIMEOUT_MS = 45000;
    var RELOAD_POLL_MS = 1500;
    var RELOAD_MAX_ATTEMPTS = 20;
    var H = React.createElement;
    var FRAGMENT = React.Fragment || "div";

    // ── Built-in bilingual dictionary (kept in sync with locale/zh.json and locale/en.json) ──
    var COPY = {
  "zh": {
    "app.name": "千问 Token Plan 全能版",
    "app.tagline": "一个面板管理模型、凭据、Credits、Harness 权益与媒体/语音工具。",
    "app.summary": "管理千问 Token Plan 的凭据、模型目录、Credits 与 Harness 权益额度、预算策略、媒体与实时语音。",
    "common.loading": "加载中…",
    "common.retry": "重试",
    "common.refresh": "刷新",
    "common.refreshing": "刷新中…",
    "common.save": "保存",
    "common.saving": "保存中…",
    "common.cancel": "取消",
    "common.close": "关闭",
    "common.copy": "复制",
    "common.copied": "已复制",
    "common.copyFailed": "复制失败，请手动选择文本",
    "common.unknown": "未知",
    "common.na": "不可用",
    "common.yes": "是",
    "common.no": "否",
    "common.none": "无",
    "common.enabled": "已启用",
    "common.disabled": "已停用",
    "common.notEnabled": "未启用",
    "common.available": "可用",
    "common.unavailable": "不可用",
    "common.failed": "失败",
    "common.ok": "正常",
    "common.error": "错误",
    "common.warning": "警告",
    "common.remove": "移除",
    "common.confirmRemove": "确认移除",
    "common.cancelRemove": "取消",
    "common.source": "来源",
    "common.time": "时间",
    "common.value": "值",
    "common.status": "状态",
    "common.actions": "操作",
    "common.unit": "单位",
    "common.notTested": "未实测",
    "common.noKey": "无 Key",
    "common.readonly": "只读",
    "common.done": "完成",
    "common.apply": "应用",
    "source.gateway": "控制台同步",
    "source.estimated": "本地估算",
    "source.fallback": "内置兜底",
    "source.unknown": "未知来源",
    "source.credential": "凭据库",
    "source.environment": "环境变量",
    "source.alias": "旧别名",
    "source.none": "无",
    "charge.equity": "Token Plan 权益",
    "charge.paid": "88 折按量",
    "charge.credits": "模型 Credits",
    "charge.budget": "月度预算已用尽",
    "charge.paused": "通道已暂停",
    "refresh.scope.plan": "套餐额度",
    "refresh.scope.equities": "Harness 权益",
    "refresh.scope.models": "模型目录",
    "charge.unknown": "计费来源未知",
    "tabs.overview": "概览",
    "tabs.credentials": "凭据",
    "tabs.models": "模型目录",
    "tabs.policy": "预算与策略",
    "tabs.harness": "Harness 权益",
    "tabs.media": "媒体",
    "tabs.voice": "实时语音",
    "tabs.diagnostics": "诊断导出",
    "badge.ariaLabel": "打开千问 Token Plan 额度摘要",
    "badge.title": "千问 Token Plan 全能版",
    "badge.loading": "Token Plan …",
    "badge.error": "Token Plan !",
    "badge.noData": "Token Plan",
    "badge.plan": "套餐",
    "badge.creditsRemaining": "Credits 剩余 {remaining}",
    "badge.creditsUnknown": "Credits 未知",
    "badge.popoverTitle": "千问 Token Plan 摘要",
    "badge.equityTitle": "Harness 权益",
    "badge.openFull": "打开插件详情页可查看完整面板：凭据、模型、预算与诊断。",
    "badge.refresh": "刷新额度",
    "badge.refreshing": "刷新中…",
    "badge.refreshDone": "额度已刷新（{time}）",
    "badge.refreshPartial": "部分额度刷新失败：{items}",
    "badge.noEquity": "暂无 Harness 权益数据",
    "badge.lastUpdated": "面板读取 {time}",
    "badge.stale": "刷新失败，显示的是上次数据",
    "badge.retry": "重试",
    "badge.noDataHint": "尚未取得额度状态。",
    "panel.lastUpdated": "上次刷新：{time}",
    "panel.autoRefresh": "每 20 秒自动刷新（页面不可见时暂停）",
    "panel.loading": "正在读取插件状态…",
    "panel.loadError": "无法读取插件状态",
    "panel.staleError": "刷新失败，当前保留上次数据",
    "panel.retry": "重试",
    "panel.version": "版本 {version}",
    "panel.noKey": "尚未配置 Token Plan Key，模型与媒体功能暂不可用",
    "panel.refresh": "立即刷新",
    "panel.refreshing": "刷新中…",
    "panel.refreshDone": "状态已刷新",
    "panel.refreshPartial": "刷新完成，但以下项失败：{items}",
    "panel.tabLabel": "千问 Token Plan 面板分类",
    "overview.title": "概览",
    "overview.planTitle": "套餐与 Credits",
    "overview.tier": "套餐档位",
    "overview.tierSource": "套餐来源",
    "overview.fetchedAt": "采集时间",
    "overview.resetAt": "周期重置",
    "overview.planError": "额度同步异常",
    "overview.creditsTotal": "总额度",
    "overview.creditsUsed": "已用",
    "overview.creditsRemaining": "剩余",
    "overview.creditsUnknown": "暂未取得 Credits 数据（需控制台只读授权或等待控制台同步）",
    "overview.periodTitle": "本周期调用",
    "overview.periodAnchor": "周期起点",
    "overview.periodAnchorSource": "周期来源",
    "overview.totalCalls": "总调用次数",
    "overview.byEquity": "按权益",
    "overview.harnessTitle": "Token Plan 权益额度",
    "overview.harnessHint": "按月的 Token Plan 权益免费额度（Harness 各权益独立计量）。超出后的 88 折按量默认关闭，不占 Credits。",
    "overview.equitiesLayer": "Token Plan 权益额度",
    "overview.equity": "权益",
    "overview.used": "已用",
    "overview.remaining": "剩余",
    "overview.total": "总量",
    "overview.unit": "单位",
    "overview.source": "来源",
    "overview.charge": "计费来源",
    "overview.emptyEquities": "暂无权益额度数据",
    "overview.warningsTitle": "警告",
    "overview.conflictsTitle": "冲突",
    "overview.noWarnings": "没有警告或冲突",
    "overview.credsTitle": "凭据状态",
    "overview.tokenPlanKey": "Token Plan Key",
    "overview.paygKey": "PAYG Key",
    "overview.console": "控制台授权",
    "overview.configured": "已配置",
    "overview.notConfigured": "未配置",
    "overview.providerTitle": "模型路由",
    "overview.provider": "Provider",
    "overview.models": "对话模型数",
    "overview.site": "站点",
    "overview.endpoint": "端点",
    "overview.registered": "已注册",
    "overview.unregistered": "未注册",
    "overview.noData": "暂无数据",
    "overview.calls": "次",
    "overview.rawBreakdown": "原始计数",
    "creds.title": "凭据与控制台授权",
    "creds.desc": "密钥只写入 Host 凭据库，浏览器拿不到明文；这里只显示掩码与来源。",
    "creds.secretNote": "提交后输入框立即清空，服务器不会回传密钥值。",
    "creds.tokenPlanTitle": "Token Plan Key（sk-sp-）",
    "creds.tokenPlanDesc": "用于模型对话、内置工具、图像、视频、TTS、ASR、决策模型与实时语音，全部消耗 Credits。",
    "creds.tokenPlanTip": "必须以 sk-sp- 开头。误填 sk-ws- 或 sk- 开头的按量 Key 会走错计费通道，面板会拒绝提交。",
    "creds.paygTitle": "PAYG Key（sk-ws- / 旧 sk-）",
    "creds.paygDesc": "仅用于个人版 Standard / Pro 的 Harness 权益 MCP（One Key），独立计量，不占 Credits。",
    "creds.paygTip": "接受 sk-ws- 或旧 sk- 开头；不能填 sk-sp- 开头的 Token Plan Key。可选配置。",
    "creds.currentState": "当前状态",
    "creds.configured": "已配置",
    "creds.notConfigured": "未配置",
    "creds.invalidPrefix": "前缀不符合预期",
    "creds.validPrefix": "前缀有效",
    "creds.aliasUsed": "当前生效来源是旧引用 {alias}",
    "creds.validPrefixWarn": "当前保存的 Key 前缀可能不匹配该通道，请核对后重新保存。",
    "creds.inputPlaceholder": "粘贴新 Key 后保存（不会回显）",
    "creds.save": "保存 Key",
    "creds.saving": "保存中…",
    "creds.saved": "凭据已保存",
    "creds.removed": "凭据已移除",
    "creds.remove": "移除已保存的 Key",
    "creds.confirmRemove": "确认移除",
    "creds.cancelRemove": "取消",
    "creds.err.emptyToken": "请输入 Token Plan Key（sk-sp- 开头）",
    "creds.err.wrongTypeToken": "这是 PAYG Key（sk-ws- / sk- 开头），不能用于 Token Plan Credits 通道；请填写 sk-sp- 开头的订阅 Key。",
    "creds.err.badPrefixToken": "Token Plan Key 必须以 sk-sp- 开头。",
    "creds.err.badCharsToken": "Key 只能包含可见 ASCII 字符，请去掉空格、换行、引号或 Bearer 前缀。",
    "creds.err.emptyPayg": "请输入按量付费 Key（sk-ws- 或旧 sk- 开头）",
    "creds.err.wrongTypePayg": "这是 Token Plan 订阅 Key（sk-sp- 开头），不能用于 Harness 权益通道；请填写 sk-ws- 或旧 sk- 开头的按量 Key。",
    "creds.err.badPrefixPayg": "PAYG Key 必须以 sk-ws- 或旧 sk- 开头。",
    "creds.err.badCharsPayg": "Key 只能包含可见 ASCII 字符，请去掉空格、换行、引号或 Bearer 前缀。",
    "creds.err.emptyAk": "请输入阿里云 AccessKey ID",
    "creds.err.emptySk": "请输入阿里云 AccessKey Secret",
    "creds.consoleTitle": "控制台只读授权（可选增强）",
    "creds.consoleDesc": "用于查询真实套餐 Credits 与 Harness 权益额度。非官方接口，失败会自动降级为本地估算，不影响核心功能。",
    "creds.consoleDefaultOff": "consoleAuth 默认关闭：需在插件配置中显式启用后，这里才能发起登录；未启用时显示“未启用”。",
    "creds.consoleUnsupported": "未启用：当前 Host 未提供控制台授权能力（consoleAuth 关闭或环境不支持）。",
    "creds.consoleMode": "授权模式",
    "creds.consoleModeNone": "未登录",
    "creds.consoleModeOauth": "OAuth 已登录",
    "creds.consoleModeAksk": "AK/SK 已配置",
    "creds.consoleConfigured": "已配置",
    "creds.login": "控制台 OAuth 登录",
    "creds.loggingIn": "正在发起登录…",
    "creds.loginPending": "等待浏览器中完成授权…完成后会自动刷新额度。",
    "creds.loginCancel": "取消登录",
    "creds.loginUrl": "授权链接",
    "creds.loginOpen": "在新窗口打开",
    "creds.logout": "退出登录",
    "creds.loginStarted": "已发起登录，请按提示在浏览器中完成授权。",
    "creds.loginCancelled": "已取消登录",
    "creds.loggedOut": "已退出控制台授权并清除远程快照",
    "creds.akskTitle": "阿里云 AK/SK（只读控制台查询，可选）",
    "creds.akskDesc": "与 OAuth 二选一；AK/SK 只读授权用于查询额度，不会用于模型或媒体调用。",
    "creds.akLabel": "AccessKey ID",
    "creds.skLabel": "AccessKey Secret",
    "creds.akskSave": "保存 AK/SK",
    "creds.akskRemove": "清除 AK/SK",
    "creds.akskSaved": "AK/SK 已保存",
    "creds.akskRemoved": "AK/SK 已清除",
    "creds.akskPartial": "AK/SK 只保存了一部分，请重试保存另一项或重新保存。",
    "creds.show": "显示",
    "creds.hide": "隐藏",
    "creds.noService": "当前 profile 没有 credentials 服务，无法从面板写入凭据；请在 DSH 凭据库或环境变量中配置。",
    "models.title": "模型目录与 Provider",
    "models.desc": "只刷新 /models 与目录缓存，不触发任何付费能力探测。",
    "models.provider": "Provider",
    "models.providerId": "Provider ID",
    "models.registered": "已注册",
    "models.unregistered": "未注册",
    "models.modelsCount": "模型数量",
    "models.catalogSource": "目录来源",
    "models.sourceBuiltin": "内置快照",
    "models.sourceLive": "实时目录",
    "models.sourceCache": "本地缓存",
    "models.syncedAt": "最近同步",
    "models.catalogError": "目录错误",
    "models.endpoint": "端点",
    "models.site": "站点",
    "models.siteReason": "站点判定依据",
    "models.refresh": "刷新模型目录",
    "models.refreshing": "刷新中…",
    "models.refreshDone": "模型目录已刷新",
    "models.refreshFailed": "模型目录刷新失败：{detail}",
    "models.unregisteredHint": "provider 当前未注册：可能 registerProvider=false（观察模式），或初始化失败。面板、工具与 MCP 仍可独立使用。",
    "models.noData": "暂无 provider 数据",
    "models.visibilityTitle": "模型选择列表",
    "models.visibilityDesc": "关闭的模型不再出现在 DSH 模型选择列表中；若某个已有会话正使用被关闭的模型，需要重新选择其他模型。修改即时生效，状态保存到插件数据目录 models.json（不触发插件重载）。",
    "models.noneVisibleWarn": "全部模型均已关闭：DSH 模型选择列表将为空，请至少启用一个模型。",
    "models.visibilityCount": "可见 {enabled} / {total} 个模型",
    "models.visibilityHidden": "已关闭 {n} 个",
    "models.showAll": "全部启用",
    "models.hideAll": "全部关闭",
    "models.visible": "显示",
    "models.hidden": "已关闭",
    "models.visibilityToggle": "在模型选择列表中显示 {id}",
    "models.visibilitySaving": "正在保存模型显示设置…",
    "models.visibilityDone": "已更新模型显示设置",
    "models.visibilityFailed": "模型显示设置保存失败",
    "models.empty": "当前目录中没有可显示的对话模型",
    "policy.title": "预算与策略",
    "policy.desc": "默认 Token Plan 权益额度优先、用尽即停；超额按量、各权益月度预算与暂停开关都在这里生效。",
    "policy.harnessPolicy": "Harness 计费策略",
    "policy.freeOnly": "free-only（仅用免费额度）",
    "policy.allowOverage": "allow-overage（允许超额按量）",
    "policy.overageTitle": "允许 Harness 超额 88 折按量",
    "policy.freeOnlyDesc": "免费额度用尽后停止对应 Harness 通道并回落 Credits，不产生现金账单。",
    "policy.allowOverageDesc": "免费额度用尽后按目录价 88 折按量计费，不占 Credits；仍受「各权益月度预算」上限约束（预算耗尽同样拦截）。",
    "policy.overageWarn": "开启后会生成真实按量费用；请确认已设置各权益月度预算（预算耗尽即拦截）并知悉计费规则。",
    "policy.harnessPolicyNow": "当前 harnessPolicy：{value}",
    "policy.allowOverageNow": "当前 allowOverage：{value}",
    "policy.pauseCredits": "暂停 Credits 通道",
    "policy.pauseCreditsDesc": "暂停后模型请求、媒体工具、决策模型与实时语音等 Credits 调用会被本地拦截，不发请求、不扣费。",
    "policy.pauseHarness": "暂停 Harness 权益通道",
    "policy.pauseHarnessDesc": "暂停后所有 Harness 权益 MCP 不会挂载、服务端内置工具不再声明，也不会产生 Harness 费用。",
    "policy.budgetsTitle": "各权益月度预算",
    "policy.budgetUsed": "本周期已用 {used} / {limit} {unit}",
    "policy.budgetExhausted": "已用尽（{used} / {limit} {unit}）— 已停止该通道",
    "policy.budgetsDesc": "单位分别为：图像=张、TTS=字符、ASR=秒、搜索/网页/代码=次；超过上限即停止对应通道，随订阅周期重置。0 表示该项预算为 0；留空无效。",
    "policy.budgetInvalid": "预算必须是大于等于 0 的数字：{items}",
    "policy.budget.image_generation": "图像生成（张）",
    "policy.budget.tts": "语音合成（字符）",
    "policy.budget.asr": "语音识别（秒）",
    "policy.budget.search_pro": "联网搜索增强（次）",
    "policy.budget.vertical_search": "垂类搜索（次）",
    "policy.budget.webfetch": "网页解析（次）",
    "policy.budget.code_interpreter": "代码解释器（次）",
    "policy.save": "保存策略",
    "policy.saved": "已保存",
    "policy.saving": "保存中…",
    "policy.savedReloading": "已保存。插件可能正在重载，正在等待状态恢复…",
    "policy.reloaded": "已保存，插件已恢复连接",
    "policy.reloadPending": "已保存，但插件尚未恢复响应，请稍后点击“立即刷新”重试。",
    "policy.reloadHint": "普通配置保存通常会重载插件行；重载期间对话可能短暂中断，保存后请稍候。",
    "policy.discard": "放弃未保存的修改",
    "policy.dirty": "有未保存的修改",
    "policy.configUnavailable": "当前 Host 不支持配置保存",
    "policy.configRejected": "配置被 Host 拒绝",
    "policy.pausedBadge": "已暂停",
    "policy.noPolicy": "暂无策略数据",
    "harness.title": "Harness 权益（MCP）",
    "harness.desc": "个人版 Standard / Pro 的 Harness 权益通过按量 Key 接入 MCP，独立计量、不占 Credits；默认 free-only。",
    "harness.enabled": "MCP 权益总开关",
    "harness.reason": "当前判定",
    "harness.reason.off": "已关闭（mcpEquity=off）",
    "harness.reason.no-manager": "Host 没有 mcpManager 服务",
    "harness.reason.no-key": "等待 PAYG Key",
    "harness.reason.ok": "已就绪",
    "harness.reason.paused": "已暂停（pauseHarness）",
    "harness.reason.none-mounted": "未挂载任何权益服务",
    "harness.reason.team-unsupported": "团队版不支持 Harness 权益 MCP",
    "harness.reason.plan-ineligible": "当前套餐不支持 Harness 权益",
    "harness.reason.init-failed": "MCP 初始化失败",
    "harness.keyPresent": "PAYG Key 状态",
    "harness.keyMissing": "未配置 PAYG Key",
    "harness.noKeyHint": "请先在“凭据”页配置 sk-ws-（或旧 sk-）按量 Key，再刷新状态。",
    "harness.toolLoading": "工具加载模式",
    "harness.onDemand": "on-demand（按需加载，省 schema Token）",
    "harness.eager": "eager（预加载全部工具）",
    "harness.toolLoadingTitle": "MCP 工具加载模式",
    "harness.toolLoadingDesc": "on-demand 默认更省上下文；修改后会保存到配置并可能触发插件重载。",
    "harness.saveToolLoading": "保存加载模式",
    "harness.serversTitle": "权益服务列表",
    "harness.service": "服务",
    "harness.key": "权益键",
    "harness.mounted": "已挂载",
    "harness.state": "状态",
    "harness.empty": "暂无权益服务（可能未配置 PAYG Key、总开关关闭或暂不支持 MCP）。",
    "harness.state.ready": "就绪",
    "harness.state.connecting": "连接中",
    "harness.state.failed": "失败",
    "harness.state.disabled": "已停用",
    "harness.state.waiting-credentials": "等待凭据",
    "harness.state.unknown": "未知",
    "harness.mountedYes": "是",
    "harness.mountedNo": "否",
    "harness.customTitle": "自定义 MCP 服务（只读）",
    "harness.customDesc": "RAG、Memory、Managed Agent、云沙箱等无免费额度的平台服务，以及未来新增服务，通过配置文件中的 extraMcpServers 接入（必须显式标记会产生按量费用）。面板此处只读展示服务列表，不直接新增或修改 URL。",
    "harness.customList": "自定义服务配置",
    "harness.none": "无",
    "media.title": "媒体默认模型",
    "media.desc": "图像、视频、TTS 与 ASR 的默认模型；媒体调用本身由工具或对话触发，面板不做批量或后台生成。",
    "media.enabled": "媒体工具",
    "media.disabledHint": "媒体工具当前未启用（mediaTools=false），仍可查看默认模型与模型清单。",
    "media.defaults": "默认模型",
    "media.defaultImageModel": "默认图像模型",
    "media.defaultVideoModel": "默认视频模型",
    "media.imageModels": "图像模型",
    "media.videoModels": "视频模型",
    "media.ttsModels": "TTS 模型",
    "media.asrModels": "ASR 模型",
    "media.saveDefaults": "保存默认模型",
    "media.saved": "默认模型已保存",
    "media.empty": "暂无",
    "media.defaultsHint": "修改默认模型会写入配置并可能触发插件重载。",
    "voice.title": "实时语音（本机助手）",
    "voice.desc": "仅支持运行 DSH 的本机且具备麦克风/扬声器；必须由你手动启动，不后台常驻、不自动重连。Key 由 Host 经环境变量注入子进程，不进入浏览器。",
    "voice.supported": "环境支持",
    "voice.unsupported": "当前环境不支持实时语音",
    "voice.running": "运行状态",
    "voice.runningNow": "运行中",
    "voice.stopped": "未运行",
    "voice.python": "Python",
    "voice.pythonMissing": "未检测到",
    "voice.deps": "Python 依赖",
    "voice.depOk": "就绪",
    "voice.depMissing": "缺失",
    "voice.start": "开始实时语音",
    "voice.starting": "启动中…",
    "voice.stop": "停止实时语音",
    "voice.stopping": "停止中…",
    "voice.started": "实时语音已启动",
    "voice.stoppedMsg": "实时语音已停止",
    "voice.pid": "进程 PID",
    "voice.startedAt": "启动时间",
    "voice.lastError": "最近错误",
    "voice.hint": "提示",
    "voice.pipHint": "缺少依赖时请在 Host 本机 Python 环境手动安装：pip install websockets sounddevice certifi（插件不会自动安装）。",
    "voice.note": "实时语音消耗 Credits；启动前请确认余额。远程执行主机或无音频环境不可用。",
    "voice.noKey": "需要先配置 Token Plan Key（sk-sp-）才能启动实时语音。",
    "voice.startFailed": "启动失败",
    "voice.stopFailed": "停止失败",
    "diagnostics.title": "诊断与导出",
    "diagnostics.desc": "下方是脱敏后的只读状态 JSON（仅掩码与来源，不含任何密钥值），可直接复制给支持排查使用。",
    "diagnostics.checks": "诊断检查",
    "diagnostics.check": "检查项",
    "diagnostics.result": "结果",
    "diagnostics.detail": "详情",
    "diagnostics.warnings": "警告",
    "diagnostics.conflicts": "冲突",
    "diagnostics.none": "无",
    "diagnostics.exportTitle": "只读状态 JSON",
    "diagnostics.copy": "复制 JSON",
    "diagnostics.copied": "已复制到剪贴板",
    "diagnostics.copyFailed": "复制失败，请手动选中下方文本复制",
    "diagnostics.devTitle": "开发/验证标记",
    "diagnostics.noKey": "当前环境未配置 Token Plan Key",
    "diagnostics.ok": "通过",
    "diagnostics.fail": "异常",
    "diagnostics.redacted": "导出前客户端会额外过滤 value/secret/token 等敏感字段。",
    "error.network": "无法连接到 Host 服务，请确认 DSH 仍在运行",
    "error.timeout": "请求超时，请重试",
    "error.badResponse": "Host 返回了无法解析的响应"
  },
  "en": {
    "app.name": "Qwen Token Plan All-in-One",
    "app.tagline": "One panel for models, credentials, Credits, Harness benefits, media and voice tools.",
    "app.summary": "Manage Qwen Token Plan credentials, model catalog, Credits & Harness benefit quotas, budget policy, media defaults and realtime voice.",
    "common.loading": "Loading…",
    "common.retry": "Retry",
    "common.refresh": "Refresh",
    "common.refreshing": "Refreshing…",
    "common.save": "Save",
    "common.saving": "Saving…",
    "common.cancel": "Cancel",
    "common.close": "Close",
    "common.copy": "Copy",
    "common.copied": "Copied",
    "common.copyFailed": "Copy failed; please select the text manually",
    "common.unknown": "Unknown",
    "common.na": "N/A",
    "common.yes": "Yes",
    "common.no": "No",
    "common.none": "None",
    "common.enabled": "Enabled",
    "common.disabled": "Disabled",
    "common.notEnabled": "Not enabled",
    "common.available": "Available",
    "common.unavailable": "Unavailable",
    "common.failed": "Failed",
    "common.ok": "OK",
    "common.error": "Error",
    "common.warning": "Warning",
    "common.remove": "Remove",
    "common.confirmRemove": "Confirm remove",
    "common.cancelRemove": "Cancel",
    "common.source": "Source",
    "common.time": "Time",
    "common.value": "Value",
    "common.status": "Status",
    "common.actions": "Actions",
    "common.unit": "Unit",
    "common.notTested": "Not live-tested",
    "common.noKey": "No key",
    "common.readonly": "Read-only",
    "common.done": "Done",
    "common.apply": "Apply",
    "source.gateway": "Console sync",
    "source.estimated": "Local estimate",
    "source.fallback": "Built-in fallback",
    "source.unknown": "Unknown source",
    "source.credential": "Credential store",
    "source.environment": "Environment",
    "source.alias": "Legacy alias",
    "source.none": "None",
    "charge.equity": "Token Plan benefit",
    "charge.paid": "Pay-as-you-go (12% off)",
    "charge.credits": "Model Credits",
    "charge.budget": "Monthly budget exhausted",
    "charge.paused": "Channel paused",
    "refresh.scope.plan": "plan quota",
    "refresh.scope.equities": "Harness benefits",
    "refresh.scope.models": "model catalog",
    "charge.unknown": "Unknown charge source",
    "tabs.overview": "Overview",
    "tabs.credentials": "Credentials",
    "tabs.models": "Models",
    "tabs.policy": "Budget & policy",
    "tabs.harness": "Harness benefits",
    "tabs.media": "Media",
    "tabs.voice": "Realtime voice",
    "tabs.diagnostics": "Diagnostics",
    "badge.ariaLabel": "Open the Qwen Token Plan quota summary",
    "badge.title": "Qwen Token Plan All-in-One",
    "badge.loading": "Token Plan …",
    "badge.error": "Token Plan !",
    "badge.noData": "Token Plan",
    "badge.plan": "Plan",
    "badge.creditsRemaining": "{remaining} Credits left",
    "badge.creditsUnknown": "Credits unknown",
    "badge.popoverTitle": "Qwen Token Plan summary",
    "badge.equityTitle": "Harness benefits",
    "badge.openFull": "Open the plugin details page for the full panel: credentials, models, budgets and diagnostics.",
    "badge.refresh": "Refresh quota",
    "badge.refreshing": "Refreshing…",
    "badge.refreshDone": "Quota refreshed ({time})",
    "badge.refreshPartial": "Some quota refreshes failed: {items}",
    "badge.noEquity": "No Harness benefit data yet",
    "badge.lastUpdated": "Panel read at {time}",
    "badge.stale": "Refresh failed; showing the last known data",
    "badge.retry": "Retry",
    "badge.noDataHint": "Quota status has not been loaded yet.",
    "panel.lastUpdated": "Last refreshed: {time}",
    "panel.autoRefresh": "Auto-refreshes every 20 s (paused while the page is hidden)",
    "panel.loading": "Reading plugin status…",
    "panel.loadError": "Unable to read plugin status",
    "panel.staleError": "Refresh failed; keeping the last known data",
    "panel.retry": "Retry",
    "panel.version": "Version {version}",
    "panel.noKey": "No Token Plan key configured yet; model and media features are unavailable",
    "panel.refresh": "Refresh now",
    "panel.refreshing": "Refreshing…",
    "panel.refreshDone": "Status refreshed",
    "panel.refreshPartial": "Refresh finished, but these items failed: {items}",
    "panel.tabLabel": "Qwen Token Plan panel sections",
    "overview.title": "Overview",
    "overview.planTitle": "Plan & Credits",
    "overview.tier": "Plan tier",
    "overview.tierSource": "Plan source",
    "overview.fetchedAt": "Fetched at",
    "overview.resetAt": "Cycle reset",
    "overview.planError": "Quota sync issue",
    "overview.creditsTotal": "Total",
    "overview.creditsUsed": "Used",
    "overview.creditsRemaining": "Remaining",
    "overview.creditsUnknown": "No Credits data yet (needs read-only console authorization or a console sync)",
    "overview.periodTitle": "Calls this cycle",
    "overview.periodAnchor": "Period anchor",
    "overview.periodAnchorSource": "Anchor source",
    "overview.totalCalls": "Total calls",
    "overview.byEquity": "By benefit",
    "overview.harnessTitle": "Token Plan benefit quotas",
    "overview.harnessHint": "Monthly Token Plan benefit quota (each Harness benefit is metered separately). Overage pay-as-you-go at 12% off is off by default and never uses Credits.",
    "overview.equitiesLayer": "Token Plan benefit quotas",
    "overview.equity": "Benefit",
    "overview.used": "Used",
    "overview.remaining": "Remaining",
    "overview.total": "Total",
    "overview.unit": "Unit",
    "overview.source": "Source",
    "overview.charge": "Charge source",
    "overview.emptyEquities": "No benefit quota data yet",
    "overview.warningsTitle": "Warnings",
    "overview.conflictsTitle": "Conflicts",
    "overview.noWarnings": "No warnings or conflicts",
    "overview.credsTitle": "Credential status",
    "overview.tokenPlanKey": "Token Plan key",
    "overview.paygKey": "PAYG key",
    "overview.console": "Console authorization",
    "overview.configured": "Configured",
    "overview.notConfigured": "Not configured",
    "overview.providerTitle": "Model routing",
    "overview.provider": "Provider",
    "overview.models": "Chat models",
    "overview.site": "Site",
    "overview.endpoint": "Endpoint",
    "overview.registered": "Registered",
    "overview.unregistered": "Not registered",
    "overview.noData": "No data yet",
    "overview.calls": "calls",
    "overview.rawBreakdown": "Raw counters",
    "creds.title": "Credentials & console authorization",
    "creds.desc": "Keys are written to the Host credential store only; the browser never sees plaintext. Only masks and sources are shown here.",
    "creds.secretNote": "The input clears as soon as it is submitted; the server never sends the key value back.",
    "creds.tokenPlanTitle": "Token Plan key (sk-sp-)",
    "creds.tokenPlanDesc": "Used for chat, built-in tools, image, video, TTS, ASR, decision model and realtime voice — all billed in Credits.",
    "creds.tokenPlanTip": "Must start with sk-sp-. A PAYG key starting with sk-ws- or sk- would be billed on the wrong channel; the panel refuses to submit it.",
    "creds.paygTitle": "PAYG key (sk-ws- / legacy sk-)",
    "creds.paygDesc": "Used only for the Harness benefit MCP (One Key) on personal Standard / Pro plans; metered separately and never charged in Credits.",
    "creds.paygTip": "Accepts sk-ws- or legacy sk-. Must not be a Token Plan key starting with sk-sp-. Optional.",
    "creds.currentState": "Current state",
    "creds.configured": "Configured",
    "creds.notConfigured": "Not configured",
    "creds.invalidPrefix": "Unexpected prefix",
    "creds.validPrefix": "Valid prefix",
    "creds.aliasUsed": "Currently effective source is the legacy reference {alias}",
    "creds.validPrefixWarn": "The stored key's prefix may not match this channel; please verify and save it again.",
    "creds.inputPlaceholder": "Paste a new key and save (never echoed)",
    "creds.save": "Save key",
    "creds.saving": "Saving…",
    "creds.saved": "Credential saved",
    "creds.removed": "Credential removed",
    "creds.remove": "Remove stored key",
    "creds.confirmRemove": "Confirm remove",
    "creds.cancelRemove": "Cancel",
    "creds.err.emptyToken": "Enter a Token Plan key (starts with sk-sp-)",
    "creds.err.wrongTypeToken": "That is a PAYG key (sk-ws- / sk-), not valid for the Token Plan Credits channel. Use a subscription key starting with sk-sp-.",
    "creds.err.badPrefixToken": "The Token Plan key must start with sk-sp-.",
    "creds.err.badCharsToken": "The key may contain visible ASCII characters only; remove spaces, newlines, quotes or a Bearer prefix.",
    "creds.err.emptyPayg": "Enter a pay-as-you-go key (sk-ws- or legacy sk-)",
    "creds.err.wrongTypePayg": "That is a Token Plan subscription key (sk-sp-), not valid for the Harness benefits channel. Use a PAYG key starting with sk-ws- or legacy sk-.",
    "creds.err.badPrefixPayg": "The PAYG key must start with sk-ws- or legacy sk-.",
    "creds.err.badCharsPayg": "The key may contain visible ASCII characters only; remove spaces, newlines, quotes or a Bearer prefix.",
    "creds.err.emptyAk": "Enter the Alibaba Cloud AccessKey ID",
    "creds.err.emptySk": "Enter the Alibaba Cloud AccessKey Secret",
    "creds.consoleTitle": "Read-only console authorization (optional)",
    "creds.consoleDesc": "Queries real plan Credits and Harness benefit quotas. This is an unofficial interface; on failure the plugin falls back to local estimates without affecting core features.",
    "creds.consoleDefaultOff": "consoleAuth is off by default: enable it explicitly in the plugin config to sign in from here; otherwise it shows “Not enabled”.",
    "creds.consoleUnsupported": "Not enabled: this Host does not offer console authorization (consoleAuth is off or the environment does not support it).",
    "creds.consoleMode": "Authorization mode",
    "creds.consoleModeNone": "Not signed in",
    "creds.consoleModeOauth": "Signed in via OAuth",
    "creds.consoleModeAksk": "AK/SK configured",
    "creds.consoleConfigured": "Configured",
    "creds.login": "Sign in with console OAuth",
    "creds.loggingIn": "Starting sign-in…",
    "creds.loginPending": "Waiting for authorization in the browser… quotas refresh automatically when it completes.",
    "creds.loginCancel": "Cancel sign-in",
    "creds.loginUrl": "Authorization link",
    "creds.loginOpen": "Open in a new window",
    "creds.logout": "Sign out",
    "creds.loginStarted": "Sign-in started; complete authorization in the browser as prompted.",
    "creds.loginCancelled": "Sign-in cancelled",
    "creds.loggedOut": "Signed out of console authorization and cleared the remote snapshot",
    "creds.akskTitle": "Alibaba Cloud AK/SK (read-only console query, optional)",
    "creds.akskDesc": "Alternative to OAuth. Read-only AK/SK is used only for quota queries, never for model or media calls.",
    "creds.akLabel": "AccessKey ID",
    "creds.skLabel": "AccessKey Secret",
    "creds.akskSave": "Save AK/SK",
    "creds.akskRemove": "Clear AK/SK",
    "creds.akskSaved": "AK/SK saved",
    "creds.akskRemoved": "AK/SK cleared",
    "creds.akskPartial": "Only part of the AK/SK pair was saved; retry saving the other item or save both again.",
    "creds.show": "Show",
    "creds.hide": "Hide",
    "creds.noService": "This profile has no credentials service, so the panel cannot write credentials. Configure them in the DSH credential store or environment variables.",
    "models.title": "Model catalog & provider",
    "models.desc": "Only refreshes /models and the catalog cache; never triggers paid capability probing.",
    "models.provider": "Provider",
    "models.providerId": "Provider ID",
    "models.registered": "Registered",
    "models.unregistered": "Not registered",
    "models.modelsCount": "Models",
    "models.catalogSource": "Catalog source",
    "models.sourceBuiltin": "Built-in snapshot",
    "models.sourceLive": "Live catalog",
    "models.sourceCache": "Local cache",
    "models.syncedAt": "Last synced",
    "models.catalogError": "Catalog error",
    "models.endpoint": "Endpoint",
    "models.site": "Site",
    "models.siteReason": "Site detection reason",
    "models.refresh": "Refresh model catalog",
    "models.refreshing": "Refreshing…",
    "models.refreshDone": "Model catalog refreshed",
    "models.refreshFailed": "Model catalog refresh failed: {detail}",
    "models.unregisteredHint": "The provider is not registered: registerProvider may be false (observe mode) or initialization failed. The panel, tools and MCP still work independently.",
    "models.noData": "No provider data yet",
    "models.visibilityTitle": "Model picker",
    "models.visibilityDesc": "Switched-off models no longer appear in the DSH model picker; a session already using one must pick another model. Changes apply immediately and are saved to models.json in the plugin data directory (no plugin reload needed).",
    "models.noneVisibleWarn": "All models are switched off: the DSH model picker will be empty. Enable at least one model.",
    "models.visibilityCount": "{enabled} of {total} models visible",
    "models.visibilityHidden": "{n} hidden",
    "models.showAll": "Enable all",
    "models.hideAll": "Disable all",
    "models.visible": "Shown",
    "models.hidden": "Hidden",
    "models.visibilityToggle": "Show {id} in the model picker",
    "models.visibilitySaving": "Saving model visibility…",
    "models.visibilityDone": "Model visibility updated",
    "models.visibilityFailed": "Failed to save model visibility",
    "models.empty": "No chat models available in the catalog",
    "policy.title": "Budget & policy",
    "policy.desc": "Token Plan benefit quotas come first and stop when exhausted; overage pay-as-you-go, monthly budgets and pause switches require explicit action here.",
    "policy.harnessPolicy": "Harness billing policy",
    "policy.freeOnly": "free-only (free quotas only)",
    "policy.allowOverage": "allow-overage (allow paid overage)",
    "policy.overageTitle": "Allow Harness overage pay-as-you-go (12% off)",
    "policy.freeOnlyDesc": "When free quotas run out, the Harness channel stops and falls back to Credits; no cash bill is generated.",
    "policy.allowOverageDesc": "When free quotas run out, usage is billed pay-as-you-go at 12% off list price and does not use Credits; the monthly budgets still cap it (crossing a budget also blocks).",
    "policy.overageWarn": "Enabling this generates real pay-as-you-go charges; make sure the monthly budgets are set (a budget cap blocks) and you understand the billing rules.",
    "policy.harnessPolicyNow": "Current harnessPolicy: {value}",
    "policy.allowOverageNow": "Current allowOverage: {value}",
    "policy.pauseCredits": "Pause the Credits channel",
    "policy.pauseCreditsDesc": "Blocks model requests, media tools, the decision model and realtime voice locally while paused; no request is sent and nothing is charged.",
    "policy.pauseHarness": "Pause the Harness benefits channel",
    "policy.pauseHarnessDesc": "No Harness benefit MCP is mounted and no server-side built-in tool is declared while paused.",
    "policy.budgetsTitle": "Monthly budgets per benefit",
    "policy.budgetUsed": "Used this period: {used} / {limit} {unit}",
    "policy.budgetExhausted": "Exhausted ({used} / {limit} {unit}) — channel stopped",
    "policy.budgetsDesc": "Units: image = images, TTS = characters, ASR = seconds, search/web/code = calls; crossing a limit stops that channel until the subscription period resets. 0 means a zero budget; blank is invalid.",
    "policy.budgetInvalid": "Budgets must be numbers >= 0: {items}",
    "policy.budget.image_generation": "Image generation (images)",
    "policy.budget.tts": "Text-to-speech (characters)",
    "policy.budget.asr": "Speech recognition (seconds)",
    "policy.budget.search_pro": "Enhanced web search (calls)",
    "policy.budget.vertical_search": "Vertical search (calls)",
    "policy.budget.webfetch": "Web fetch (calls)",
    "policy.budget.code_interpreter": "Code interpreter (calls)",
    "policy.save": "Save policy",
    "policy.saved": "Saved",
    "policy.saving": "Saving…",
    "policy.savedReloading": "Saved. The plugin may be reloading; waiting for status to recover…",
    "policy.reloaded": "Saved; the plugin is back online",
    "policy.reloadPending": "Saved, but the plugin has not responded yet. Try “Refresh now” shortly.",
    "policy.reloadHint": "Saving ordinary config keys usually reloads the plugin row; chat may briefly pause during reload.",
    "policy.discard": "Discard unsaved changes",
    "policy.dirty": "Unsaved changes",
    "policy.configUnavailable": "This Host does not support config saving",
    "policy.configRejected": "Configuration was rejected by the Host",
    "policy.pausedBadge": "Paused",
    "policy.noPolicy": "No policy data yet",
    "harness.title": "Harness benefits (MCP)",
    "harness.desc": "Harness benefits on personal Standard / Pro use the PAYG key to mount MCP servers; metered separately and never charged in Credits; free-only by default.",
    "harness.enabled": "MCP benefits master switch",
    "harness.reason": "Current reason",
    "harness.reason.off": "Off (mcpEquity=off)",
    "harness.reason.no-manager": "Host has no mcpManager service",
    "harness.reason.no-key": "Waiting for the PAYG key",
    "harness.reason.ok": "Ready",
    "harness.reason.paused": "Paused (pauseHarness)",
    "harness.reason.none-mounted": "No benefit servers mounted",
    "harness.reason.team-unsupported": "Harness benefit MCP is not available on team plans",
    "harness.reason.plan-ineligible": "Current plan is not eligible for Harness benefits",
    "harness.reason.init-failed": "MCP initialization failed",
    "harness.keyPresent": "PAYG key status",
    "harness.keyMissing": "PAYG key not configured",
    "harness.noKeyHint": "Configure the sk-ws- (or legacy sk-) PAYG key on the Credentials tab, then refresh status.",
    "harness.toolLoading": "Tool loading mode",
    "harness.onDemand": "on-demand (load tools as needed; saves schema tokens)",
    "harness.eager": "eager (preload all tools)",
    "harness.toolLoadingTitle": "MCP tool loading mode",
    "harness.toolLoadingDesc": "on-demand uses less context by default; saving writes config and may reload the plugin.",
    "harness.saveToolLoading": "Save loading mode",
    "harness.serversTitle": "Benefit servers",
    "harness.service": "Service",
    "harness.key": "Benefit key",
    "harness.mounted": "Mounted",
    "harness.state": "State",
    "harness.empty": "No benefit servers (PAYG key may be missing, the master switch may be off, or MCP is unsupported).",
    "harness.state.ready": "Ready",
    "harness.state.connecting": "Connecting",
    "harness.state.failed": "Failed",
    "harness.state.disabled": "Disabled",
    "harness.state.waiting-credentials": "Waiting for credentials",
    "harness.state.unknown": "Unknown",
    "harness.mountedYes": "Yes",
    "harness.mountedNo": "No",
    "harness.customTitle": "Custom MCP servers (read-only)",
    "harness.customDesc": "Platform services with no free quota (RAG, Memory, Managed Agent, sandbox Harness Agent) and future servers are added through extraMcpServers in the config file (must explicitly opt in to pay-as-you-go charges). This panel only lists servers read-only and does not add or edit URLs.",
    "harness.customList": "Custom server config",
    "harness.none": "None",
    "media.title": "Default media models",
    "media.desc": "Default models for image, video, TTS and ASR. Media calls are triggered by tools or chat; the panel never runs batch or background generation.",
    "media.enabled": "Media tools",
    "media.disabledHint": "Media tools are currently disabled (mediaTools=false); you can still view default models and model lists.",
    "media.defaults": "Default models",
    "media.defaultImageModel": "Default image model",
    "media.defaultVideoModel": "Default video model",
    "media.imageModels": "Image models",
    "media.videoModels": "Video models",
    "media.ttsModels": "TTS models",
    "media.asrModels": "ASR models",
    "media.saveDefaults": "Save default models",
    "media.saved": "Default models saved",
    "media.empty": "None",
    "media.defaultsHint": "Changing default models writes config and may reload the plugin.",
    "voice.title": "Realtime voice (local helper)",
    "voice.desc": "Only on the machine running DSH with a microphone and speakers; you must start it manually — no background daemon and no auto-reconnect. The Host injects the key into the child process via environment variables; it never reaches the browser.",
    "voice.supported": "Environment support",
    "voice.unsupported": "Realtime voice is not supported in this environment",
    "voice.running": "Running state",
    "voice.runningNow": "Running",
    "voice.stopped": "Stopped",
    "voice.python": "Python",
    "voice.pythonMissing": "Not detected",
    "voice.deps": "Python dependencies",
    "voice.depOk": "Ready",
    "voice.depMissing": "Missing",
    "voice.start": "Start realtime voice",
    "voice.starting": "Starting…",
    "voice.stop": "Stop realtime voice",
    "voice.stopping": "Stopping…",
    "voice.started": "Realtime voice started",
    "voice.stoppedMsg": "Realtime voice stopped",
    "voice.pid": "Process PID",
    "voice.startedAt": "Started at",
    "voice.lastError": "Last error",
    "voice.hint": "Hint",
    "voice.pipHint": "Install missing dependencies manually in the Host's local Python: pip install websockets sounddevice certifi (the plugin never auto-installs).",
    "voice.note": "Realtime voice consumes Credits; check your balance before starting. Not available on remote executors or headless machines without audio.",
    "voice.noKey": "Configure the Token Plan key (sk-sp-) before starting realtime voice.",
    "voice.startFailed": "Start failed",
    "voice.stopFailed": "Stop failed",
    "diagnostics.title": "Diagnostics & export",
    "diagnostics.desc": "The read-only JSON below is the redacted status (masks and sources only, never a key value); copy it for troubleshooting.",
    "diagnostics.checks": "Diagnostic checks",
    "diagnostics.check": "Check",
    "diagnostics.result": "Result",
    "diagnostics.detail": "Detail",
    "diagnostics.warnings": "Warnings",
    "diagnostics.conflicts": "Conflicts",
    "diagnostics.none": "None",
    "diagnostics.exportTitle": "Read-only status JSON",
    "diagnostics.copy": "Copy JSON",
    "diagnostics.copied": "Copied to clipboard",
    "diagnostics.copyFailed": "Copy failed; select the text below and copy manually",
    "diagnostics.devTitle": "Development / verification flags",
    "diagnostics.noKey": "No Token Plan key configured in this environment",
    "diagnostics.ok": "Pass",
    "diagnostics.fail": "Issue",
    "diagnostics.redacted": "The client additionally filters value/secret/token-like fields before export.",
    "error.network": "Cannot reach the Host service; make sure DSH is still running",
    "error.timeout": "Request timed out; please retry",
    "error.badResponse": "The Host returned an unreadable response"
  }
};

    // ── Small, side-effect free helpers ───────────────────────────────────────────────────────
    function obj(value) { return value !== null && typeof value === "object" && !Array.isArray(value) ? value : {}; }
    function arr(value) { return Array.isArray(value) ? value : []; }
    function str(value) { return typeof value === "string" ? value : ""; }
    function isFiniteNumber(value) { return typeof value === "number" && isFinite(value); }
    function normalizeError(err) {
      if (!err) return { code: "", message: "" };
      if (typeof err === "string") return { code: "", message: err };
      return {
        code: typeof err.code === "string" ? err.code : "",
        message: typeof err.message === "string" ? err.message : String(err)
      };
    }
    function errorText(error, t) {
      var info = normalizeError(error);
      if (info.code === "TIMEOUT") return t("error.timeout");
      if (info.code === "NETWORK") return t("error.network");
      if (info.code === "BAD_RESPONSE") return t("error.badResponse");
      if (info.message && info.code && info.message.indexOf(info.code) === -1) return info.message + " (" + info.code + ")";
      return info.message || info.code || t("common.error");
    }
    function makeT(lang) {
      var dict = COPY[lang] || COPY.zh;
      return function t(key, vars) {
        var text = dict[key];
        if (text === undefined) text = COPY.zh[key];
        if (text === undefined) text = COPY.en[key];
        if (text === undefined) text = String(key);
        if (vars && typeof text === "string" && text.indexOf("{") !== -1) {
          text = text.replace(/\{(\w+)\}/g, function (match, name) {
            return Object.prototype.hasOwnProperty.call(vars, name) && vars[name] !== null && vars[name] !== undefined ? String(vars[name]) : match;
          });
        }
        return text;
      };
    }
    function fmtNum(value, lang) {
      if (value === null || value === undefined || value === "") return "—";
      var n = Number(value);
      if (!isFinite(n)) return "—";
      try { return n.toLocaleString(lang === "en" ? "en-US" : "zh-CN"); }
      catch (_) { return String(n); }
    }
    // Credits 与千问控制台后台保持一致：固定两位小数（如 2,110.96 / 197,889.04）。
    // 不能沿用 fmtNum 的整数格式，否则小数用量会被四舍五入掉。
    function fmtCredits(value, lang) {
      if (value === null || value === undefined || value === "") return "—";
      var n = Number(value);
      if (!isFinite(n)) return "—";
      try {
        return n.toLocaleString(lang === "en" ? "en-US" : "zh-CN", {
          minimumFractionDigits: 2, maximumFractionDigits: 2
        });
      } catch (_) { return n.toFixed(2); }
    }
    // 百分比固定一位小数（与千问官网「剩余量 191,556.86 (95.8%)」口径一致）。
    function fmtPercent(value, lang) {
      if (value === null || value === undefined || value === "") return "—";
      var n = Number(value);
      if (!isFinite(n)) return "—";
      try {
        return n.toLocaleString(lang === "en" ? "en-US" : "zh-CN", {
          minimumFractionDigits: 1, maximumFractionDigits: 1
        });
      } catch (_) { return n.toFixed(1); }
    }
    // 剩余额度百分比：按官网「剩余量 (百分比)」的口径，用 剩余 ÷ 总额 计算（0–100）。
    // 没有有效的总额/剩余数据时返回 null，避免渲染出 NaN% / Infinity%。
    function creditsRemainingPercent(credits) {
      var c = obj(credits);
      if (!isFiniteNumber(c.total) || c.total <= 0) return null;
      if (!isFiniteNumber(c.remaining)) return null;
      var pct = (c.remaining / c.total) * 100;
      if (!isFinite(pct)) return null;
      return Math.max(0, Math.min(100, pct));
    }
    function percentSuffix(percent, lang) {
      return isFiniteNumber(percent) ? " (" + fmtPercent(percent, lang) + "%)" : "";
    }
    function fmtTime(value, lang) {
      if (value === null || value === undefined || value === "") return "—";
      var d = value instanceof Date ? value : new Date(value);
      if (isNaN(d.getTime())) return "—";
      try {
        return d.toLocaleString(lang === "en" ? "en-US" : "zh-CN", {
          year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false
        });
      } catch (_) { return d.toISOString(); }
    }
    // Sensitive field names and URL query parameters. Keep this list shared by the
    // diagnostics export and the read-only custom MCP server list so a secret can
    // never leak through `extraMcpServers[].url` or a nested URL-ish field.
    var SENSITIVE_KEY_RE = /^(value|secret|apiKey|api_key|accessKeySecret|access_key_secret|accessKeyId|access_key_id|authorization|password|passwd|cookie|cookies|privateKey|private_key|clientSecret|client_secret|token|accessToken|access_token|refreshToken|refresh_token|idToken|id_token|headers)$/i;
    var SENSITIVE_QUERY_RE = /([?&](?:key|api[_-]?key|access[_-]?key(?:_?(?:id|secret))?|secret|access[_-]?token|refresh[_-]?token|id[_-]?token|token|password|passwd|sig|signature|auth)=)[^&#\s]*/gi;
    function redactUrlSecrets(value) {
      if (typeof value !== "string" || value.indexOf("=") === -1) return value;
      return value.replace(SENSITIVE_QUERY_RE, "$1[redacted]");
    }
    function redactForExport(value, key) {
      if (key && SENSITIVE_KEY_RE.test(key)) return "[redacted]";
      if (Array.isArray(value)) return value.map(function (item) { return redactForExport(item, ""); });
      if (value !== null && typeof value === "object") {
        var out = {};
        Object.keys(value).forEach(function (k) { out[k] = redactForExport(value[k], k); });
        return out;
      }
      if (typeof value === "string") return redactUrlSecrets(value);
      return value;
    }
    function refreshScopeLabel(t, scope) {
      var known = ["plan", "equities", "models"];
      return known.indexOf(scope) !== -1 ? t("refresh.scope." + scope) : String(scope);
    }
    function joinLocalized(items, lang) {
      return items.join(lang === "zh" ? "、" : ", ");
    }
    function isHttpUrl(value) {
      return /^https?:\/\//i.test(str(value));
    }

    // ── Locale detection: ctx.locale → document <html lang> → navigator.language → zh ────────
    function readCtxLocale(ctx) {
      var candidates = [];
      try {
        if (ctx) {
          if (ctx.locale) candidates.push(ctx.locale);
          if (typeof ctx.get === "function") {
            try { var service = ctx.get("locale"); if (service) candidates.push(service); } catch (_) {}
          }
        }
      } catch (_) {}
      for (var i = 0; i < candidates.length; i += 1) {
        var candidate = candidates[i];
        try {
          if (typeof candidate === "string") return candidate;
          if (candidate && typeof candidate.getLocale === "function") {
            var snap = candidate.getLocale();
            var active = snap && (snap.active || snap.locale || snap.language);
            if (typeof active === "string") return active;
          }
          if (candidate && typeof candidate.current === "string") return candidate.current;
          if (candidate && typeof candidate.active === "string") return candidate.active;
          if (candidate && typeof candidate.locale === "string") return candidate.locale;
          if (candidate && typeof candidate.language === "string") return candidate.language;
        } catch (_) {}
      }
      return "";
    }
    function detectLang(ctx) {
      var raw = readCtxLocale(ctx);
      if (!raw) {
        try { raw = typeof document !== "undefined" && document.documentElement ? String(document.documentElement.lang || "") : ""; } catch (_) { raw = ""; }
      }
      if (!raw) {
        try { raw = typeof navigator !== "undefined" ? String(navigator.language || (navigator.languages && navigator.languages[0]) || "") : ""; } catch (_) { raw = ""; }
      }
      var code = raw.toLowerCase();
      if (code.indexOf("zh") === 0) return "zh";
      if (code.indexOf("en") === 0) return "en";
      return "zh";
    }
    function useLang(ctx) {
      var pair = React.useState(function () { return detectLang(ctx); });
      var lang = pair[0]; var setLang = pair[1];
      React.useEffect(function () {
        function update() {
          var next = detectLang(ctx);
          setLang(function (prev) { return prev === next ? prev : next; });
        }
        update();
        var observer = null;
        try {
          if (typeof MutationObserver === "function" && typeof document !== "undefined" && document.documentElement) {
            observer = new MutationObserver(update);
            observer.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
          }
        } catch (_) {}
        try { if (typeof window !== "undefined" && typeof window.addEventListener === "function") window.addEventListener("locale/change", update); } catch (_) {}
        return function () {
          try { if (observer) observer.disconnect(); } catch (_) {}
          try { if (typeof window !== "undefined" && typeof window.removeEventListener === "function") window.removeEventListener("locale/change", update); } catch (_) {}
        };
      }, [ctx]);
      return lang;
    }

    // ── HTTP API (same-origin prefix route, cookie-authenticated by the page) ────────────────
    function ApiError(message, code, status) {
      this.name = "ApiError";
      this.isApiError = true;
      this.message = message || "Request failed";
      this.code = code || "UNKNOWN";
      this.status = typeof status === "number" ? status : 0;
    }
    ApiError.prototype = Object.create(Error.prototype);
    ApiError.prototype.constructor = ApiError;

    function makeApi() {
      function request(path, options) {
        var opts = options || {};
        var method = opts.method || "GET";
        var timeoutMs = typeof opts.timeoutMs === "number" ? opts.timeoutMs : REQUEST_TIMEOUT_MS;
        var controller = typeof AbortController === "function" ? new AbortController() : null;
        var timer = null;
        var timedOut = false;
        var abortedExternally = false;
        var onExternalAbort = null;
        if (controller && opts.signal) {
          if (opts.signal.aborted) { abortedExternally = true; controller.abort(); }
          else if (typeof opts.signal.addEventListener === "function") {
            onExternalAbort = function () { abortedExternally = true; controller.abort(); };
            opts.signal.addEventListener("abort", onExternalAbort, { once: true });
          }
        }
        if (controller && timeoutMs > 0) {
          timer = setTimeout(function () { timedOut = true; controller.abort(); }, timeoutMs);
        }
        var headers = { accept: "application/json" };
        var init = { method: method, credentials: "same-origin", headers: headers, cache: "no-store" };
        if (opts.body !== undefined) { headers["content-type"] = "application/json"; init.body = JSON.stringify(opts.body); }
        if (controller) init.signal = controller.signal;
        var response = null;
        var cleanup = function () {
          if (timer !== null) { clearTimeout(timer); timer = null; }
          if (onExternalAbort && opts.signal && typeof opts.signal.removeEventListener === "function") {
            try { opts.signal.removeEventListener("abort", onExternalAbort); } catch (_) {}
          }
        };
        return Promise.resolve().then(function () {
          if (typeof fetch !== "function") throw new ApiError("fetch is unavailable", "NETWORK", 0);
          return fetch(BASE + path, init);
        }).then(function (res) {
          response = res;
          if (res && typeof res.text === "function") return res.text();
          if (res && typeof res.json === "function") return res.json().then(function (value) { return JSON.stringify(value); });
          return "";
        }).then(function (raw) {
          var payload = null;
          if (raw) {
            try { payload = JSON.parse(raw); } catch (_) { throw new ApiError("Host returned an unreadable response", "BAD_RESPONSE", response ? response.status : 0); }
          }
          var ok = response ? response.ok : false;
          if (!ok || payload === null || typeof payload !== "object" || payload.ok === false) {
            var errObj = payload && typeof payload === "object" && payload.error && typeof payload.error === "object" ? payload.error : null;
            var code = errObj && typeof errObj.code === "string" ? errObj.code : "HTTP_" + (response ? response.status : 0);
            var message = errObj && typeof errObj.message === "string" && errObj.message
              ? errObj.message
              : (payload && typeof payload.message === "string" && payload.message ? payload.message : "HTTP " + (response ? response.status : 0));
            throw new ApiError(message, code, response ? response.status : 0);
          }
          return payload;
        }).catch(function (err) {
          if (err && err.isApiError) throw err;
          if (timedOut) throw new ApiError("Request timed out", "TIMEOUT", 0);
          if (abortedExternally || (opts.signal && opts.signal.aborted)) throw new ApiError("Request aborted", "ABORTED", 0);
          throw new ApiError(err && err.message ? err.message : "Network request failed", "NETWORK", 0);
        }).then(function (value) { cleanup(); return value; }, function (err) { cleanup(); throw err; });
      }
      return {
        request: request,
        status: function (signal) { return request("/status", { signal: signal }); },
        refresh: function (scope, signal) { return request("/refresh", { method: "POST", body: { scope: scope || "all" }, timeoutMs: REFRESH_TIMEOUT_MS, signal: signal }); },
        saveModels: function (patch) { return request("/models", { method: "POST", body: patch || {} }); },
        setCredential: function (id, value) { return request("/credentials", { method: "POST", body: { id: id, action: "set", value: value } }); },
        removeCredential: function (id) { return request("/credentials", { method: "POST", body: { id: id, action: "remove" } }); },
        login: function () { return request("/login", { method: "POST", body: {}, timeoutMs: 30000 }); },
        cancelLogin: function () { return request("/login/cancel", { method: "POST", body: {} }); },
        logout: function () { return request("/logout", { method: "POST", body: {} }); },
        saveConfig: function (patch) { return request("/config", { method: "POST", body: { patch: patch } }); },
        voiceStart: function (options) { return request("/voice/start", { method: "POST", body: options || {} }); },
        voiceStop: function () { return request("/voice/stop", { method: "POST", body: {} }); }
      };
    }
    var api = makeApi();

    function hasStatusShape(payload) {
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) return false;
      var keys = ["plugin", "provider", "credentials", "auth", "tier", "usage", "mcp", "media", "policy", "realtime", "diagnostics", "dev"];
      var count = 0;
      for (var i = 0; i < keys.length; i += 1) { if (payload[keys[i]] && typeof payload[keys[i]] === "object") count += 1; }
      return count >= 2;
    }

    // ── Shared status store: initial load, 20 s polling while visible, abort on release ─────
    function createStatusStore() {
      var snapshot = { data: null, loading: true, error: null, updatedAt: null, stale: false };
      var listeners = new Set();
      var timer = null;
      var count = 0;
      var controller = null;
      var inflight = null;
      var disposed = false;
      function emit() {
        var list = [];
        listeners.forEach(function (fn) { list.push(fn); });
        for (var i = 0; i < list.length; i += 1) { try { list[i](snapshot); } catch (_) {} }
      }
      function reload() {
        if (disposed) return Promise.resolve(null);
        if (inflight) return inflight;
        controller = typeof AbortController === "function" ? new AbortController() : null;
        var signal = controller ? controller.signal : undefined;
        var local = null;
        local = api.status(signal).then(function (data) {
          // A request aborted by stop()/dispose() may still resolve if the fetch
          // implementation ignores AbortSignal; never let that stale snapshot
          // overwrite newer data.
          if (disposed || (signal && signal.aborted)) return null;
          snapshot = { data: data, loading: false, error: null, updatedAt: Date.now(), stale: false };
          emit();
          return data;
        }).catch(function (err) {
          if (disposed) return null;
          var info = normalizeError(err);
          if (info.code === "ABORTED") return null;
          snapshot = {
            data: snapshot.data,
            loading: false,
            error: info,
            updatedAt: snapshot.updatedAt,
            stale: snapshot.data !== null
          };
          emit();
          return null;
        }).then(function (value) { if (inflight === local) inflight = null; return value; });
        inflight = local;
        return local;
      }
      function adopt(payload) {
        if (disposed) return false;
        if (!hasStatusShape(payload)) return false;
        snapshot = { data: payload, loading: false, error: null, updatedAt: Date.now(), stale: false };
        emit();
        return true;
      }
      function adoptOrReload(payload) {
        if (adopt(payload)) return Promise.resolve(payload);
        return reload();
      }
      function schedule() {
        if (timer !== null) { clearTimeout(timer); timer = null; }
        if (count <= 0 || disposed) return;
        timer = setTimeout(function () {
          timer = null;
          if (count <= 0 || disposed) return;
          var hidden = false;
          try { hidden = typeof document !== "undefined" && document.visibilityState === "hidden"; } catch (_) {}
          if (hidden) { schedule(); return; }
          reload().then(function () { schedule(); });
        }, POLL_MS);
      }
      function start() {
        if (disposed) return;
        count += 1;
        if (count === 1) { reload(); schedule(); }
      }
      function stop() {
        count = Math.max(0, count - 1);
        if (count === 0) {
          if (timer !== null) { clearTimeout(timer); timer = null; }
          // Detach the in-flight promise before aborting: a stop()+start() in the
          // same tick (e.g. a quick remount) must start a fresh request instead of
          // reusing the aborted one (which would leave the panel loading for 20 s).
          inflight = null;
          if (controller && typeof controller.abort === "function") { try { controller.abort(); } catch (_) {} }
        }
      }
      function dispose() {
        disposed = true;
        count = 0;
        inflight = null;
        if (timer !== null) { clearTimeout(timer); timer = null; }
        if (controller && typeof controller.abort === "function") { try { controller.abort(); } catch (_) {} }
        listeners.clear();
      }
      function subscribe(fn) {
        listeners.add(fn);
        return function () { listeners.delete(fn); };
      }
      function setData(data) {
        snapshot = { data: data, loading: false, error: null, updatedAt: Date.now(), stale: false };
        emit();
      }
      return {
        get: function () { return snapshot; },
        subscribe: subscribe,
        start: start,
        stop: stop,
        reload: reload,
        adopt: adopt,
        adoptOrReload: adoptOrReload,
        setData: setData,
        dispose: dispose
      };
    }
    function useStatus(store) {
      var pair = React.useState(function () { return store.get(); });
      var snap = pair[0]; var setSnap = pair[1];
      React.useEffect(function () {
        setSnap(store.get());
        var unsub = store.subscribe(setSnap);
        store.start();
        return function () { unsub(); store.stop(); };
      }, [store]);
      return snap;
    }

    // ── DOM-free copy helper (clipboard API with a temporary textarea fallback) ──────────────
    function legacyCopy(text) {
      try {
        if (typeof document === "undefined" || typeof document.createElement !== "function") return false;
        var area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "readonly");
        area.style.position = "fixed";
        area.style.top = "-1000px";
        area.style.opacity = "0";
        var host = document.body || document.documentElement;
        if (!host || typeof host.appendChild !== "function") return false;
        host.appendChild(area);
        area.select();
        var ok = typeof document.execCommand === "function" && document.execCommand("copy");
        if (area.parentNode) area.parentNode.removeChild(area);
        return !!ok;
      } catch (_) { return false; }
    }
    function copyText(text) {
      try {
        if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
          return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
        }
      } catch (_) {}
      return Promise.resolve(legacyCopy(text));
    }

    var CSS_TEXT = [
      ".qtpa-panel{color:var(--dsw-alias-label-primary,#1f2328);background:var(--dsw-alias-bg-base,#ffffff);border:1px solid var(--dsw-alias-border-l2,rgba(120,120,140,.28));border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:14px;font-size:13px;line-height:1.5;text-align:left}",
      ".qtpa-panel *,.qtpa-badge-wrap *,.qtpa-popover *{box-sizing:border-box}",
      ".qtpa-header{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:10px 16px}",
      ".qtpa-header-main{min-width:0;display:flex;flex-direction:column;gap:4px}",
      ".qtpa-title{margin:0;font-size:16px;line-height:1.35;font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}",
      ".qtpa-subtitle{margin:0;font-size:12px;color:var(--dsw-alias-label-tertiary,#6e7781)}",
      ".qtpa-header-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px}",
      ".qtpa-meta{font-size:11px;color:var(--dsw-alias-label-tertiary,#6e7781)}",
      ".qtpa-chips{display:flex;flex-wrap:wrap;align-items:center;gap:6px}",
      ".qtpa-chip{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:1px 7px;border-radius:999px;font-size:11px;line-height:18px;border:1px solid var(--dsw-alias-border-l2,rgba(120,120,140,.3));background:var(--dsw-alias-bg-l1,rgba(120,120,140,.08));color:var(--dsw-alias-label-secondary,#57606a);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".qtpa-chip-success{color:var(--dsw-alias-state-success-primary,#1a7f37);border-color:var(--dsw-alias-state-success-primary,#1a7f37);background:var(--dsw-alias-state-success-tertiary,rgba(26,127,55,.10))}",
      ".qtpa-chip-warn{color:var(--dsw-alias-state-warn-label,#b45309);border-color:var(--dsw-alias-state-warn-primary,#b45309);background:var(--dsw-alias-state-warn-tertiary,rgba(180,83,9,.10))}",
      ".qtpa-chip-error{color:var(--dsw-alias-label-error,#c62828);border-color:var(--dsw-alias-state-error-primary,#c62828);background:var(--dsw-alias-state-error-secondary,rgba(198,40,40,.10))}",
      ".qtpa-chip-brand{color:var(--dsw-alias-brand-text,#3b59e8);border-color:var(--dsw-alias-brand-primary,#4d6bfe);background:var(--dsw-alias-appearance-selected-fill,rgba(77,107,254,.10))}",
      ".qtpa-btn{appearance:none;-webkit-appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:4px;border:1px solid var(--dsw-alias-border-l2,rgba(120,120,140,.35));background:var(--dsw-alias-button-elevated-fill,var(--dsw-alias-bg-base,#ffffff));color:var(--dsw-alias-label-primary,#1f2328);border-radius:8px;padding:5px 12px;font-size:12px;line-height:1.4;font-family:inherit;cursor:pointer;white-space:nowrap}",
      ".qtpa-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(120,120,140,.12))}",
      ".qtpa-btn:disabled{opacity:.55;cursor:not-allowed}",
      ".qtpa-btn-primary{background:var(--dsw-alias-button-primary-fill,#4d6bfe);border-color:var(--dsw-alias-button-primary-fill,#4d6bfe);color:var(--dsw-alias-label-on-color,#ffffff)}",
      ".qtpa-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover,#3b59e8)}",
      ".qtpa-btn-danger{color:var(--dsw-alias-label-error,#c62828);border-color:var(--dsw-alias-state-error-primary,#c62828);background:transparent}",
      ".qtpa-btn-danger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-danger,rgba(198,40,40,.10))}",
      ".qtpa-btn-sm{padding:3px 9px;font-size:11px;border-radius:7px}",
      ".qtpa-btn-link{border-color:transparent;background:transparent;color:var(--dsw-alias-link,#3b59e8);padding:2px 4px}",
      ".qtpa-tabs{display:flex;flex-wrap:wrap;gap:4px;border-bottom:1px solid var(--dsw-alias-border-l2,rgba(120,120,140,.25));padding-bottom:6px}",
      ".qtpa-tab{appearance:none;border:1px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary,#57606a);font-size:12px;line-height:1.4;padding:5px 10px;border-radius:8px;cursor:pointer;font-family:inherit}",
      ".qtpa-tab:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(120,120,140,.12))}",
      ".qtpa-tab[aria-selected=\"true\"]{color:var(--dsw-alias-label-primary,#1f2328);background:var(--dsw-alias-interactive-bg-active,rgba(120,120,140,.18));font-weight:600}",
      ".qtpa-panel :focus-visible,.qtpa-badge:focus-visible,.qtpa-popover :focus-visible,.qtpa-tab:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:2px}",
      ".qtpa-tabpanel{display:flex;flex-direction:column;gap:12px}",
      ".qtpa-card{border:1px solid var(--dsw-alias-border-l2,rgba(120,120,140,.24));border-radius:10px;padding:12px 14px;background:var(--dsw-alias-card-fill,var(--dsw-alias-bg-l1,#f7f8fa));display:flex;flex-direction:column;gap:8px;min-width:0}",
      ".qtpa-card-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}",
      ".qtpa-card-title{margin:0;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2328)}",
      ".qtpa-desc{margin:0;font-size:12px;color:var(--dsw-alias-label-tertiary,#6e7781)}",
      ".qtpa-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}",
      ".qtpa-stack{display:flex;flex-direction:column;gap:8px}",
      ".qtpa-kv{margin:0;display:grid;grid-template-columns:minmax(96px,max-content) minmax(0,1fr);gap:5px 12px;font-size:12px}",
      ".qtpa-kv dt{color:var(--dsw-alias-label-tertiary,#6e7781)}",
      ".qtpa-kv dd{margin:0;color:var(--dsw-alias-label-primary,#1f2328);overflow-wrap:anywhere}",
      ".qtpa-quota-remaining{font-weight:600;color:var(--dsw-alias-brand-text,#3b59e8);font-variant-numeric:tabular-nums}",
      ".qtpa-quota-pct{font-weight:600;color:var(--dsw-alias-brand-text,#3b59e8);font-variant-numeric:tabular-nums}",
      ".qtpa-quota-meter{width:100%;height:8px;border-radius:999px;background:var(--dsw-alias-bg-l2,rgba(120,120,140,.18));overflow:hidden}",
      ".qtpa-quota-meter-compact{height:6px}",
      ".qtpa-quota-meter-fill{display:block;height:100%;border-radius:999px;background:var(--dsw-alias-brand-primary,#4d6bfe);transition:width .2s ease}",
      ".qtpa-quota-meter-warn .qtpa-quota-meter-fill{background:var(--dsw-alias-state-warn-primary,#b45309)}",
      ".qtpa-quota-meter-danger .qtpa-quota-meter-fill{background:var(--dsw-alias-state-error-primary,#c62828)}",
      ".qtpa-popover-meter{margin:5px 0 3px}",
      ".qtpa-label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--dsw-alias-label-secondary,#57606a);min-width:0}",
      ".qtpa-label-text{font-weight:500;color:var(--dsw-alias-label-primary,#1f2328)}",
      ".qtpa-input{width:100%;min-height:30px;padding:5px 8px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2,rgba(120,120,140,.35));background:var(--dsw-alias-bg-base,#ffffff);color:var(--dsw-alias-label-primary,#1f2328);font-size:12px;line-height:1.4;font-family:inherit}",
      ".qtpa-input::placeholder{color:var(--dsw-alias-label-tertiary,#6e7781)}",
      ".qtpa-input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4d6bfe);outline-offset:1px;border-color:var(--dsw-alias-brand-primary,#4d6bfe)}",
      ".qtpa-input[aria-invalid=\"true\"]{border-color:var(--dsw-alias-state-error-primary,#c62828)}",
      ".qtpa-help{font-size:11px;color:var(--dsw-alias-label-tertiary,#6e7781);margin:0}",
      ".qtpa-error-text{font-size:11px;color:var(--dsw-alias-label-error,#c62828);margin:0}",
      ".qtpa-ok-text{font-size:11px;color:var(--dsw-alias-state-success-primary,#1a7f37);margin:0}",
      ".qtpa-notice{padding:8px 10px;border-radius:8px;font-size:12px;border:1px solid var(--dsw-alias-border-l2,rgba(120,120,140,.3));background:var(--dsw-alias-bg-l1,rgba(120,120,140,.08));color:var(--dsw-alias-label-primary,#1f2328);overflow-wrap:anywhere}",
      ".qtpa-notice-info{border-color:var(--dsw-alias-border-selected,rgba(77,107,254,.5));background:var(--dsw-alias-appearance-selected-fill,rgba(77,107,254,.08))}",
      ".qtpa-notice-success{border-color:var(--dsw-alias-state-success-primary,#1a7f37);background:var(--dsw-alias-state-success-tertiary,rgba(26,127,55,.10));color:var(--dsw-alias-state-success-primary,#1a7f37)}",
      ".qtpa-notice-warn{border-color:var(--dsw-alias-state-warn-primary,#b45309);background:var(--dsw-alias-state-warn-tertiary,rgba(180,83,9,.10));color:var(--dsw-alias-state-warn-label,#b45309)}",
      ".qtpa-notice-error{border-color:var(--dsw-alias-state-error-primary,#c62828);background:var(--dsw-alias-state-error-secondary,rgba(198,40,40,.10));color:var(--dsw-alias-label-error,#c62828)}",
      ".qtpa-banner{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:8px;font-size:12px;border:1px solid var(--dsw-alias-state-error-primary,#c62828);background:var(--dsw-alias-state-error-secondary,rgba(198,40,40,.10));color:var(--dsw-alias-label-error,#c62828)}",
      ".qtpa-table-wrap{overflow-x:auto;max-width:100%}",
      ".qtpa-table{width:100%;border-collapse:collapse;font-size:12px}",
      ".qtpa-table th,.qtpa-table td{text-align:left;padding:5px 8px;border-bottom:1px solid var(--dsw-alias-border-l1,rgba(120,120,140,.2));vertical-align:top}",
      ".qtpa-table th{font-weight:600;color:var(--dsw-alias-label-tertiary,#6e7781);white-space:nowrap}",
      ".qtpa-table tr:last-child td{border-bottom:none}",
      ".qtpa-switch{position:relative;width:36px;height:20px;min-width:36px;padding:0;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,rgba(120,120,140,.35));background:var(--dsw-alias-bg-l2,rgba(120,120,140,.22));cursor:pointer;transition:background .15s,border-color .15s}",
      ".qtpa-switch[aria-checked=\"true\"]{background:var(--dsw-alias-brand-primary,#4d6bfe);border-color:var(--dsw-alias-brand-primary,#4d6bfe)}",
      ".qtpa-switch:disabled{opacity:.55;cursor:not-allowed}",
      ".qtpa-switch-thumb{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-switch-thumb,#ffffff);box-shadow:0 1px 2px rgba(0,0,0,.2);transition:transform .15s}",
      ".qtpa-switch[aria-checked=\"true\"] .qtpa-switch-thumb{transform:translateX(16px)}",
      ".qtpa-switch-row{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}",
      ".qtpa-model-row{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:6px 8px;border:1px solid var(--dsw-alias-border-l1,rgba(120,120,140,.2));border-radius:8px}",
      ".qtpa-model-row-side{display:flex;align-items:center;gap:8px;flex-shrink:0}",
      ".qtpa-switch-copy{display:flex;flex-direction:column;gap:2px;min-width:0}",
      ".qtpa-switch-title{font-size:12px;font-weight:500;color:var(--dsw-alias-label-primary,#1f2328)}",
      ".qtpa-pre{margin:0;padding:10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2,rgba(120,120,140,.25));background:var(--dsw-alias-bg-l1,#f6f8fa);color:var(--dsw-alias-label-primary,#1f2328);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:1.5;overflow:auto;max-height:360px;white-space:pre}",
      ".qtpa-list{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:3px;font-size:12px}",
      ".qtpa-warn-list{color:var(--dsw-alias-state-warn-label,#b45309)}",
      ".qtpa-err-list{color:var(--dsw-alias-label-error,#c62828)}",
      ".qtpa-loading{display:flex;align-items:center;gap:8px;padding:14px 4px;color:var(--dsw-alias-label-secondary,#57606a);font-size:12px}",
      ".qtpa-loading-dot{width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-brand-primary,#4d6bfe);opacity:.7}",
      ".qtpa-summary{font-size:12px;color:var(--dsw-alias-label-secondary,#57606a);line-height:1.5}",
      ".qtpa-badge-wrap{position:relative;display:inline-flex;align-items:center}",
      ".qtpa-badge{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 8px;border-radius:12px;border:1px solid var(--dsw-alias-border-l2,rgba(120,120,140,.3));background:var(--dsw-alias-interactive-bg-hover,rgba(120,120,140,.08));color:var(--dsw-alias-label-secondary,#57606a);font-family:inherit;font-size:11px;font-weight:500;line-height:1;font-variant-numeric:tabular-nums;white-space:nowrap;cursor:pointer;user-select:none;transition:background .15s,border-color .15s,color .15s}",
      ".qtpa-badge:hover,.qtpa-badge[aria-expanded=\"true\"]{background:var(--dsw-alias-interactive-bg-active,rgba(120,120,140,.18));color:var(--dsw-alias-label-primary,#1f2328)}",
      ".qtpa-badge-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-label-tertiary,#9aa0a6);flex:0 0 auto}",
      ".qtpa-badge-dot-ok{background:var(--dsw-alias-state-success-primary,#1a7f37)}",
      ".qtpa-badge-dot-error{background:var(--dsw-alias-state-error-primary,#c62828)}",
      ".qtpa-badge-dot-warn{background:var(--dsw-alias-state-warn-primary,#b45309)}",
      ".qtpa-popover{position:absolute;bottom:calc(100% + 8px);z-index:80;width:min(360px,82vw);max-height:min(62vh,540px);overflow:auto;padding:12px;border-radius:12px;background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-base,#ffffff));border:1px solid var(--dsw-alias-border-l2,rgba(120,120,140,.3));box-shadow:0 8px 28px var(--dsw-alias-bg-mask-1,rgba(0,0,0,.18));color:var(--dsw-alias-label-primary,#1f2328);font-size:12px;line-height:1.5;text-align:left}",
      ".qtpa-popover-right{right:0;left:auto}",
      ".qtpa-popover-left{left:0;right:auto}",
      ".qtpa-popover-title{margin:0 0 8px;font-size:13px;font-weight:600;display:flex;align-items:center;justify-content:space-between;gap:8px}",
    ".qtpa-popover-title-actions{display:inline-flex;align-items:center;gap:6px;flex:0 0 auto}",
    ".qtpa-badge-refresh{padding:1px 8px;font-size:11px;line-height:16px;border-radius:999px;white-space:nowrap}",
      ".qtpa-popover-section{margin-top:8px;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1,rgba(120,120,140,.2))}",
      ".qtpa-popover-row{display:flex;justify-content:space-between;gap:8px;padding:1px 0}",
      ".qtpa-popover-row-label{color:var(--dsw-alias-label-secondary,#57606a);overflow-wrap:anywhere}",
      ".qtpa-popover-row-value{font-variant-numeric:tabular-nums;white-space:nowrap}",
      "@media (max-width:560px){.qtpa-panel{padding:12px;border-radius:12px}.qtpa-kv{grid-template-columns:1fr;gap:1px 0}.qtpa-kv dd{margin-bottom:4px}.qtpa-tab{padding:5px 8px}}"
    ].join("\n");

    // ── Shared primitives (all hand-drawn; no external UI packages) ───────────────────────────
    function Chip(props) {
      return H("span", { className: "qtpa-chip" + (props.tone ? " qtpa-chip-" + props.tone : ""), title: props.title || undefined }, props.children);
    }
    function Section(props) {
      var head = (props.title || props.actions)
        ? H("div", { className: "qtpa-card-head" },
            H("div", { className: "qtpa-stack", style: { gap: 2, minWidth: 0 } },
              props.title ? H("h4", { className: "qtpa-card-title" }, props.title) : null,
              props.desc ? H("p", { className: "qtpa-desc" }, props.desc) : null
            ),
            props.actions ? H("div", { className: "qtpa-row" }, props.actions) : null
          )
        : null;
      return H("section", { className: "qtpa-card" + (props.className ? " " + props.className : "") }, head, props.children);
    }
    function Notice(props) {
      if (!props.notice) return null;
      var kind = props.notice.kind || "info";
      return H("div", { className: "qtpa-notice qtpa-notice-" + kind, role: kind === "error" ? "alert" : "status" }, props.notice.text);
    }
    function Kv(props) {
      var rows = arr(props.rows);
      return H("dl", { className: "qtpa-kv" }, rows.map(function (row, index) {
        var value = row.value;
        var empty = value === null || value === undefined || value === "";
        return H(FRAGMENT, { key: row.key || String(index) },
          H("dt", null, row.label),
          H("dd", null, empty ? "—" : value)
        );
      }));
    }
    // 官网同款剩余额度进度条：宽度 = 剩余百分比，低余量时改用告警/危险色。
    function QuotaMeter(props) {
      var pct = isFiniteNumber(props.percent) ? Math.max(0, Math.min(100, props.percent)) : null;
      if (pct === null) return null;
      var tone = pct <= 5 ? " qtpa-quota-meter-danger" : (pct <= 15 ? " qtpa-quota-meter-warn" : "");
      var text = fmtPercent(pct, props.lang) + "%";
      return H("div", {
        className: "qtpa-quota-meter" + (props.compact ? " qtpa-quota-meter-compact" : "") + tone,
        role: "progressbar",
        "aria-label": props.label,
        "aria-valuemin": 0,
        "aria-valuemax": 100,
        "aria-valuenow": Math.round(pct * 10) / 10,
        "aria-valuetext": text
      }, H("span", { className: "qtpa-quota-meter-fill", style: { width: pct.toFixed(1) + "%" } }));
    }
    var SOURCE_TONES = { gateway: "success", estimated: "warn", fallback: "brand", unknown: "", credential: "success", environment: "brand", alias: "warn", none: "" };
    var SOURCE_KEYS = ["gateway", "estimated", "fallback", "unknown", "credential", "environment", "alias", "none"];
    function sourceLabel(t, source) {
      return t("source." + (SOURCE_KEYS.indexOf(source) !== -1 ? source : "unknown"));
    }
    function SourceChip(props) {
      var source = SOURCE_KEYS.indexOf(props.source) !== -1 ? props.source : "unknown";
      return H(Chip, { tone: SOURCE_TONES[source] || "", title: props.title || sourceLabel(props.t, source) }, props.t("source." + source));
    }
    function Switch(props) {
      var label = props.label || props.ariaLabel || "";
      var disabled = !!props.disabled;
      return H("button", {
        type: "button",
        role: "switch",
        className: "qtpa-switch",
        "aria-checked": props.checked ? "true" : "false",
        "aria-label": label,
        disabled: disabled,
        onClick: function () { if (!disabled && typeof props.onChange === "function") props.onChange(!props.checked); }
      }, H("span", { className: "qtpa-switch-thumb", "aria-hidden": "true" }));
    }
    function SwitchRow(props) {
      return H("div", { className: "qtpa-switch-row" },
        H("div", { className: "qtpa-switch-copy" },
          H("span", { className: "qtpa-switch-title" }, props.title),
          props.desc ? H("span", { className: "qtpa-desc" }, props.desc) : null
        ),
        H(Switch, { checked: !!props.checked, onChange: props.onChange, disabled: !!props.disabled, label: props.title })
      );
    }
    function AlertList(props) {
      var items = arr(props.items).filter(function (item) { return typeof item === "string" && item; });
      if (!items.length) return null;
      return H("div", { className: "qtpa-stack", style: { gap: 4 } },
        H("span", { className: "qtpa-help" }, props.title),
        H("ul", { className: "qtpa-list " + (props.tone === "error" ? "qtpa-err-list" : "qtpa-warn-list") },
          items.map(function (text, index) { return H("li", { key: index }, text); })
        )
      );
    }
    var CHARGE_TONES = { equity: "brand", paid: "warn", credits: "", budget: "warn", paused: "warn", unknown: "" };
    var CHARGE_KEYS = ["equity", "paid", "credits", "budget", "paused", "unknown"];
    function chargeLabel(t, value) { return t("charge." + (CHARGE_KEYS.indexOf(value) !== -1 ? value : "unknown")); }
    function chargeTone(value) { return CHARGE_TONES[CHARGE_KEYS.indexOf(value) !== -1 ? value : "unknown"] || ""; }
    var HARNESS_STATE_KEYS = ["ready", "connecting", "failed", "disabled", "waiting-credentials", "unknown"];
    function harnessStateLabel(t, state) { return t("harness.state." + (HARNESS_STATE_KEYS.indexOf(state) !== -1 ? state : "unknown")); }
    function harnessStateTone(state) {
      if (state === "ready") return "success";
      if (state === "failed") return "error";
      if (state === "connecting" || state === "waiting-credentials") return "warn";
      return "";
    }
    function useUid(prefix) {
      var raw = "static";
      try { raw = typeof React.useId === "function" ? React.useId() : "static"; } catch (_) { raw = "static"; }
      return prefix + "-" + String(raw).replace(/[^a-zA-Z0-9_-]/g, "");
    }
    function useAction(t) {
      var busyState = React.useState("");
      var busy = busyState[0]; var setBusy = busyState[1];
      var noticeState = React.useState(null);
      var notice = noticeState[0]; var setNotice = noticeState[1];
      var mountedRef = React.useRef(true);
      var busyRef = React.useRef(false);
      var inflightRef = React.useRef(null);
      React.useEffect(function () {
        mountedRef.current = true;
        return function () { mountedRef.current = false; };
      }, []);
      var run = React.useCallback(function (key, fn, okText) {
        // Guard against a same-tick double click (state updates are async in React):
        // reuse the in-flight promise instead of starting a second action.
        if (busyRef.current && inflightRef.current) return inflightRef.current;
        busyRef.current = true;
        setBusy(key);
        setNotice(null);
        var chain = Promise.resolve().then(fn).then(function (result) {
          if (mountedRef.current) {
            var text = typeof okText === "function" ? okText(result) : okText;
            if (text) setNotice({ kind: "success", text: text });
          }
          return result;
        }).catch(function (err) {
          if (mountedRef.current) setNotice({ kind: "error", text: errorText(err, t) });
          return undefined;
        }).then(function (result) {
          busyRef.current = false;
          inflightRef.current = null;
          if (mountedRef.current) setBusy("");
          return result;
        });
        inflightRef.current = chain;
        return chain;
      }, [t]);
      return { busy: busy, notice: notice, setNotice: setNotice, setBusy: setBusy, run: run };
    }

    // ── Overview tab ─────────────────────────────────────────────────────────────────────────
    function QuotaTable(props) {
      var rows = arr(props.rows);
      var lang = props.lang;
      var t = props.t;
      if (!rows.length) {
        return H("p", { className: "qtpa-desc" }, t("overview.emptyEquities"));
      }
      return H("div", { className: "qtpa-table-wrap" },
        H("table", { className: "qtpa-table" },
          H("thead", null,
            H("tr", null,
              H("th", { scope: "col" }, t("overview.equity")),
              H("th", { scope: "col" }, t("overview.used")),
              H("th", { scope: "col" }, t("overview.remaining")),
              H("th", { scope: "col" }, t("overview.total")),
              H("th", { scope: "col" }, t("overview.charge")),
              H("th", { scope: "col" }, t("overview.source")),
              H("th", { scope: "col" }, t("overview.fetchedAt"))
            )
          ),
          H("tbody", null, rows.map(function (row, index) {
            var item = obj(row);
            var key = str(item.key) || str(item.id) || String(index);
            var total = isFiniteNumber(item.total) ? item.total : null;
            var remaining = isFiniteNumber(item.remaining) ? item.remaining : null;
            var used = isFiniteNumber(item.used) ? item.used : null;
            if (used === null && total !== null && remaining !== null) used = total - remaining;
            var unit = str(item.unit);
            var label = str(item.label) || key;
            var rawCharge = props.chargeSources ? props.chargeSources[key] : undefined;
            // Legacy charge sources (e.g. "service" from the removed service-quota layer) are
            // not in CHARGE_KEYS and render as "—" instead of a misleading "unknown" chip.
            var charge = CHARGE_KEYS.indexOf(rawCharge) !== -1 ? rawCharge : "";
            return H("tr", { key: key },
              H("td", null, label),
              H("td", null, fmtNum(used, lang)),
              H("td", null, fmtNum(remaining, lang)),
              H("td", null, fmtNum(total, lang) + (unit ? " " + unit : "")),
              H("td", null, charge ? H(Chip, { tone: chargeTone(charge) }, chargeLabel(t, charge)) : "—"),
              H("td", null, H(SourceChip, { source: str(item.source) || "unknown", t: t })),
              H("td", null, fmtTime(item.fetchedAt, lang))
            );
          }))
        )
      );
    }
    function Breakdown(props) {
      var map = obj(props.map);
      var keys = Object.keys(map);
      if (!keys.length) return null;
      return H("div", { className: "qtpa-row" },
        H("span", { className: "qtpa-help" }, props.label + ":"),
        keys.map(function (key) { return H(Chip, { key: key }, key + " · " + fmtNum(map[key], props.lang)); })
      );
    }
    function OverviewTab(props) {
      var status = props.status || {};
      var lang = props.lang;
      var t = props.t;
      var tier = obj(status.tier);
      var usage = obj(status.usage);
      var auth = obj(status.auth);
      var provider = obj(status.provider);
      var creds = obj(status.credentials);
      var tokenCred = obj(creds.tokenPlan);
      var paygCred = obj(creds.payg);
      var consoleCred = obj(creds.console);
      var diagnostics = obj(status.diagnostics);
      var warnings = arr(diagnostics.warnings);
      var conflicts = arr(diagnostics.conflicts);
      var equities = arr(usage.equities);
      // Legacy payloads may still carry usage.serviceQuotas / usage.byService / service charge
      // sources; they are intentionally ignored (Token Plan benefit equities are the only layer).
      var chargeSources = obj(usage.chargeSources);
      var credits = tier.credits && typeof tier.credits === "object" ? tier.credits : null;
      var creditsUnit = credits && str(credits.unit) ? str(credits.unit) : "Credits";
      var tierLabel = str(tier.label) || str(tier.specCode) || t("common.na");
      var tierSource = str(tier.source) || "unknown";
      var creditsUnknown = credits === null;
      var consoleOn = consoleCred.configured === true || (str(auth.mode) !== "" && str(auth.mode) !== "none");
      var creditsPct = credits ? creditsRemainingPercent(credits) : null;
      var creditRows = credits ? [
        { key: "total", label: t("overview.creditsTotal"), value: fmtCredits(credits.total, lang) + " " + creditsUnit },
        { key: "used", label: t("overview.creditsUsed"), value: fmtCredits(credits.used, lang) },
        { key: "remaining", label: t("overview.creditsRemaining"), value: H("span", { className: "qtpa-quota-remaining" },
            fmtCredits(credits.remaining, lang),
            creditsPct === null ? null : H("span", { className: "qtpa-quota-pct" }, percentSuffix(creditsPct, lang))
          ) }
      ] : [];
      var periodRows = [
        { key: "anchor", label: t("overview.periodAnchor"), value: fmtTime(usage.periodAnchor, lang) },
        { key: "anchorSource", label: t("overview.periodAnchorSource"), value: H(SourceChip, { source: str(usage.periodAnchorSource) || "unknown", t: t }) },
        { key: "calls", label: t("overview.totalCalls"), value: fmtNum(usage.totalCalls, lang) }
      ];
      var credRows = [
        { key: "tp", label: t("overview.tokenPlanKey"), value: tokenCred.configured === true ? (str(tokenCred.masked) || t("overview.configured")) : t("overview.notConfigured") },
        { key: "payg", label: t("overview.paygKey"), value: paygCred.configured === true ? (str(paygCred.masked) || t("overview.configured")) : t("overview.notConfigured") },
        { key: "console", label: t("overview.console"), value: consoleOn ? t("overview.configured") : t("overview.notConfigured") }
      ];
      var providerRows = [
        { key: "provider", label: t("overview.provider"), value: str(provider.displayName) || str(provider.id) || "—" },
        { key: "registered", label: t("common.status"), value: provider.registered === true ? t("overview.registered") : t("overview.unregistered") },
        { key: "models", label: t("overview.models"), value: fmtNum(provider.models, lang) + (provider.modelsHidden > 0 && provider.modelsAvailable > 0 ? " / " + fmtNum(provider.modelsAvailable, lang) + " · " + t("models.visibilityHidden", { n: fmtNum(provider.modelsHidden, lang) }) : "") },
        { key: "site", label: t("overview.site"), value: str(provider.site) || "—" },
        { key: "endpoint", label: t("overview.endpoint"), value: str(provider.endpoint) || "—" }
      ];
      return H(FRAGMENT, null,
        H(Section, { title: t("overview.planTitle") },
          H("div", { className: "qtpa-row" },
            H(Chip, { tone: "brand" }, tierLabel),
            str(tier.specCode) ? H(Chip, null, str(tier.specCode)) : null,
            H(SourceChip, { source: tierSource, t: t }),
            str(tier.resetAt) ? H(Chip, null, t("overview.resetAt") + " · " + fmtTime(tier.resetAt, lang)) : null
          ),
          str(tier.error) ? H("p", { className: "qtpa-error-text", role: "alert" }, t("overview.planError") + ": " + str(tier.error)) : null,
          creditsUnknown
            ? H("p", { className: "qtpa-desc" }, t("overview.creditsUnknown"))
            : H(Kv, { rows: creditRows }),
          (!creditsUnknown && creditsPct !== null)
            ? H(QuotaMeter, { percent: creditsPct, lang: lang, label: t("overview.creditsRemaining") })
            : null,
          H("p", { className: "qtpa-help" },
            t("overview.tierSource") + ": " + sourceLabel(t, tierSource) + " · " +
            t("overview.fetchedAt") + ": " + fmtTime(tier.fetchedAt, lang)
          )
        ),
        H(Section, { title: t("overview.periodTitle") },
          H(Kv, { rows: periodRows }),
          H(Breakdown, { label: t("overview.byEquity"), map: usage.byEquity, lang: lang })
        ),
        H(Section, { title: t("overview.harnessTitle"), desc: t("overview.harnessHint") },
          H("div", { className: "qtpa-stack", style: { gap: 4 } },
            H("span", { className: "qtpa-card-title", style: { fontSize: 12 } }, t("overview.equitiesLayer")),
            H(QuotaTable, { rows: equities, lang: lang, t: t, chargeSources: chargeSources })
          )
        ),
        H(Section, { title: t("overview.credsTitle") },
          H(Kv, { rows: credRows }),
          tokenCred.aliasUsed ? H("p", { className: "qtpa-help" }, t("creds.aliasUsed", { alias: str(tokenCred.aliasUsed) })) : null,
          paygCred.aliasUsed ? H("p", { className: "qtpa-help" }, t("creds.aliasUsed", { alias: str(paygCred.aliasUsed) })) : null
        ),
        H(Section, { title: t("overview.providerTitle") },
          H(Kv, { rows: providerRows }),
          str(provider.catalogSource) ? H("p", { className: "qtpa-help" }, t("models.catalogSource") + ": " + provider.catalogSource + " · " + t("models.syncedAt") + ": " + fmtTime(provider.catalogSyncedAt, lang)) : null
        ),
        H(Section, { title: t("overview.warningsTitle") + " / " + t("overview.conflictsTitle") },
          H(AlertList, { items: warnings, title: t("overview.warningsTitle"), tone: "warn" }),
          H(AlertList, { items: conflicts, title: t("overview.conflictsTitle"), tone: "error" }),
          (!warnings.length && !conflicts.length) ? H("p", { className: "qtpa-desc" }, t("overview.noWarnings")) : null
        )
      );
    }

    // ── Credentials tab ──────────────────────────────────────────────────────────────────────
    function keyRuleError(kind, raw, t) {
      var value = String(raw === null || raw === undefined ? "" : raw).trim();
      var printable = /^[\x21-\x7E]+$/;
      var hasSp = value.indexOf("sk-sp-") === 0;
      var hasWs = value.indexOf("sk-ws-") === 0;
      var hasLegacy = value.indexOf("sk-") === 0 && !hasSp && !hasWs;
      if (kind === "primary") {
        if (!value) return t("creds.err.emptyToken");
        if (hasSp) return (printable.test(value) && value.length > 6) ? "" : (value.length <= 6 ? t("creds.err.badPrefixToken") : t("creds.err.badCharsToken"));
        if (hasWs || hasLegacy) return t("creds.err.wrongTypeToken");
        return t("creds.err.badPrefixToken");
      }
      if (!value) return t("creds.err.emptyPayg");
      if (hasSp) return t("creds.err.wrongTypePayg");
      if (hasWs || hasLegacy) {
        if (!printable.test(value)) return t("creds.err.badCharsPayg");
        if (hasLegacy && value.length <= 3) return t("creds.err.badPrefixPayg");
        return "";
      }
      return t("creds.err.badPrefixPayg");
    }
    function KeySection(props) {
      var kind = props.kind;
      var cred = obj(props.cred);
      var t = props.t;
      var busy = props.busy || "";
      var uid = useUid("qtpa-key-" + kind);
      var draftState = React.useState("");
      var draft = draftState[0]; var setDraft = draftState[1];
      var confirmState = React.useState(false);
      var confirming = confirmState[0]; var setConfirming = confirmState[1];
      var liveError = draft ? keyRuleError(kind, draft, t) : "";
      var inputId = uid + "-input";
      var errId = uid + "-err";
      var saveBusy = busy === "save:" + kind;
      var removeBusy = busy === "remove:" + kind;
      var configured = cred.configured === true;
      var source = str(cred.source) || "none";
      var validPrefix = cred.validPrefix;
      var title = kind === "primary" ? t("creds.tokenPlanTitle") : t("creds.paygTitle");
      var desc = kind === "primary" ? t("creds.tokenPlanDesc") : t("creds.paygDesc");
      var tip = kind === "primary" ? t("creds.tokenPlanTip") : t("creds.paygTip");
      var placeholder = kind === "primary" ? "sk-sp-..." : "sk-ws-... / sk-...";
      var submit = function (event) {
        if (event && typeof event.preventDefault === "function") event.preventDefault();
        if (saveBusy || !draft || liveError) return;
        Promise.resolve(props.onSave(draft.trim())).then(function (ok) {
          if (ok) { setDraft(""); setConfirming(false); }
        });
      };
      var confirmRemove = function () {
        if (removeBusy) return;
        Promise.resolve(props.onRemove()).then(function (ok) { if (ok) setConfirming(false); });
      };
      return H(Section, {
        title: title, desc: desc,
        actions: H(FRAGMENT, null,
          H(SourceChip, { source: source, t: t }),
          validPrefix === true ? H(Chip, { tone: "success" }, t("creds.validPrefix")) : null,
          validPrefix === false ? H(Chip, { tone: "error" }, t("creds.invalidPrefix")) : null
        )
      },
        H("p", { className: "qtpa-help" }, tip),
        H(Kv, { rows: [
          { key: "state", label: t("creds.currentState"), value: configured
            ? H("span", { className: "qtpa-row" }, H(Chip, { tone: "success" }, t("creds.configured")), H("code", null, str(cred.masked) || "••••"))
            : t("creds.notConfigured") },
          { key: "source", label: t("common.source"), value: H(SourceChip, { source: source, t: t }) },
          { key: "ref", label: "Ref", value: str(cred.ref) || "—" }
        ] }),
        str(cred.aliasUsed) ? H("p", { className: "qtpa-help" }, t("creds.aliasUsed", { alias: str(cred.aliasUsed) })) : null,
        validPrefix === false ? H("p", { className: "qtpa-error-text", role: "alert" }, t("creds.validPrefixWarn")) : null,
        H("form", { className: "qtpa-stack", style: { gap: 6 }, onSubmit: submit, noValidate: true },
          H("label", { className: "qtpa-label", htmlFor: inputId },
            H("span", { className: "qtpa-label-text" }, title),
            H("input", {
              id: inputId, type: "password", className: "qtpa-input", value: draft, autoComplete: "off",
              spellCheck: false, placeholder: placeholder,
              "aria-invalid": draft && liveError ? "true" : "false",
              "aria-describedby": draft && liveError ? errId : undefined,
              onChange: function (event) { setDraft(event && event.target ? event.target.value : ""); }
            })
          ),
          draft && liveError ? H("p", { id: errId, className: "qtpa-error-text", role: "alert" }, liveError) : null,
          draft && !liveError ? H("p", { className: "qtpa-ok-text" }, t("creds.validPrefix")) : null,
          H("div", { className: "qtpa-row" },
            H("button", { type: "submit", className: "qtpa-btn qtpa-btn-primary", disabled: saveBusy || !draft || !!liveError },
              saveBusy ? t("creds.saving") : t("creds.save")),
            configured && !confirming ? H("button", { type: "button", className: "qtpa-btn qtpa-btn-danger", disabled: !!busy, onClick: function () { setConfirming(true); } }, t("creds.remove")) : null,
            confirming ? H(FRAGMENT, null,
              H("button", { type: "button", className: "qtpa-btn qtpa-btn-danger", disabled: removeBusy, onClick: confirmRemove },
                removeBusy ? t("common.saving") : t("creds.confirmRemove")),
              H("button", { type: "button", className: "qtpa-btn", disabled: removeBusy, onClick: function () { setConfirming(false); } }, t("creds.cancelRemove"))
            ) : null
          ),
          H("p", { className: "qtpa-help" }, t("creds.secretNote"))
        )
      );
    }
    function CredentialsTab(props) {
      var status = props.status || {};
      var t = props.t;
      var store = props.store;
      var api = props.api;
      var action = useAction(t);
      var creds = obj(status.credentials);
      var auth = obj(status.auth);
      var login = obj(auth.login);
      var consoleCred = obj(creds.console);
      var policy = obj(status.policy);
      var authMissing = status.auth === null || status.auth === undefined;
      var unsupportedState = React.useState(false);
      var loginUnsupported = unsupportedState[0]; var setLoginUnsupported = unsupportedState[1];
      // The Host reports consoleAuth=false as `credentials.console.enabled === false`
      // (lib/app.js) and `policy.consoleEnabled === false`; honour those up front so
      // the panel shows "Not enabled" instead of offering a sign-in that always fails.
      var unsupported = loginUnsupported || authMissing || str(login.error) === "not-available" || auth.available === false || status.consoleAuth === false || consoleCred.available === false || consoleCred.enabled === false || policy.consoleEnabled === false;
      var authMode = str(auth.mode) || str(consoleCred.mode) || "none";
      var modeLabel = authMode === "oauth" ? t("creds.consoleModeOauth") : (authMode === "aksk" ? t("creds.consoleModeAksk") : t("creds.consoleModeNone"));
      var pending = login.pending === true;
      var loginUrl = str(login.url);
      var loginError = str(login.error);
      var akState = React.useState("");
      var akDraft = akState[0]; var setAkDraft = akState[1];
      var skState = React.useState("");
      var skDraft = skState[0]; var setSkDraft = skState[1];
      var akUid = useUid("qtpa-aliyun");
      var saveKey = function (id, value) {
        return action.run("save:" + id, function () {
          return api.setCredential(id, value).then(function (res) {
            var cr = obj(res && res.credentialResult);
            if (res && res.credentialResult && cr.ok === false) {
              throw { code: "CREDENTIAL_REJECTED", message: str(cr.message) || t("common.error") };
            }
            if (!store.adopt(res)) return store.reload().then(function () { return res; });
            return res;
          });
        }, function (res) {
          var cr = obj(res && res.credentialResult);
          return str(cr.message) || t("creds.saved");
        }).then(function (res) { return res !== undefined; });
      };
      var removeKey = function (id) {
        return action.run("remove:" + id, function () {
          return api.removeCredential(id).then(function (res) {
            if (!store.adopt(res)) return store.reload().then(function () { return res; });
            return res;
          });
        }, function (res) {
          var cr = obj(res && res.credentialResult);
          return str(cr.message) || t("creds.removed");
        }).then(function (res) { return res !== undefined; });
      };
      var startLogin = function () {
        if (unsupported || pending) return;
        action.run("login", function () {
          return api.login().then(function (res) {
            var lr = obj((res && res.login) || (res && res.auth && res.auth.login));
            if (str(lr.error)) {
              if (lr.error === "not-available") setLoginUnsupported(true);
              throw { code: "LOGIN_" + str(lr.error).toUpperCase(), message: lr.error === "not-available" ? t("creds.consoleUnsupported") : t("common.error") + ": " + str(lr.error) };
            }
            if (!store.adopt(res)) return store.reload().then(function () { return res; });
            return res;
          });
        }, function (res) {
          var lr = obj((res && res.login) || (res && res.auth && res.auth.login));
          return lr.pending ? t("creds.loginPending") : t("creds.loginStarted");
        });
      };
      var cancelLogin = function () {
        action.run("login-cancel", function () {
          return api.cancelLogin().then(function (res) {
            if (!store.adopt(res)) return store.reload().then(function () { return res; });
            return res;
          });
        }, t("creds.loginCancelled"));
      };
      var logout = function () {
        action.run("logout", function () {
          return api.logout().then(function (res) {
            if (!store.adopt(res)) return store.reload().then(function () { return res; });
            return res;
          });
        }, t("creds.loggedOut"));
      };
      var saveAksk = function (event) {
        if (event && typeof event.preventDefault === "function") event.preventDefault();
        var ak = String(akDraft).trim();
        var sk = String(skDraft).trim();
        if (!ak || !sk) { action.setNotice({ kind: "error", text: !ak ? t("creds.err.emptyAk") : t("creds.err.emptySk") }); return; }
        action.run("aksk-save", function () {
          return api.setCredential("aliyun-ak", ak).then(function (resA) {
            return api.setCredential("aliyun-sk", sk).then(function (resB) {
              var last = resB || resA;
              if (!store.adopt(last)) return store.reload().then(function () { return last; });
              return last;
            }, function (err) {
              throw { code: "AKSK_PARTIAL", message: t("creds.akskPartial") + " (" + errorText(err, t) + ")" };
            });
          });
        }, t("creds.akskSaved")).then(function (res) {
          if (res !== undefined) { setAkDraft(""); setSkDraft(""); }
        });
      };
      var removeAksk = function () {
        action.run("aksk-remove", function () {
          return Promise.all([api.removeCredential("aliyun-ak"), api.removeCredential("aliyun-sk")]).then(function (results) {
            var last = results[1] || results[0];
            if (!store.adopt(last)) return store.reload().then(function () { return last; });
            return last;
          });
        }, t("creds.akskRemoved"));
      };
      return H(FRAGMENT, null,
        H("p", { className: "qtpa-desc" }, t("creds.desc")),
        H(Notice, { notice: action.notice }),
        H(KeySection, { kind: "primary", cred: creds.tokenPlan, t: t, busy: action.busy, onSave: function (value) { return saveKey("primary", value); }, onRemove: function () { return removeKey("primary"); } }),
        H(KeySection, { kind: "payg", cred: creds.payg, t: t, busy: action.busy, onSave: function (value) { return saveKey("bailian-mcp", value); }, onRemove: function () { return removeKey("bailian-mcp"); } }),
        H(Section, {
          title: t("creds.consoleTitle"), desc: t("creds.consoleDesc"),
          actions: H(FRAGMENT, null,
            H(Chip, { tone: authMode === "none" ? "" : "success" }, t("creds.consoleMode") + ": " + modeLabel),
            unsupported ? H(Chip, { tone: "warn" }, t("common.notEnabled")) : null
          )
        },
          H("p", { className: "qtpa-help" }, t("creds.consoleDefaultOff")),
          unsupported ? H("p", { className: "qtpa-notice qtpa-notice-warn", role: "status" }, t("creds.consoleUnsupported")) : null,
          pending ? H("p", { className: "qtpa-notice qtpa-notice-info", role: "status" }, t("creds.loginPending")) : null,
          loginUrl ? (isHttpUrl(loginUrl)
            ? H("p", { className: "qtpa-help" }, t("creds.loginUrl") + ": ", H("a", { href: loginUrl, target: "_blank", rel: "noreferrer noopener", className: "qtpa-btn qtpa-btn-link qtpa-btn-sm" }, t("creds.loginOpen")))
            : H("p", { className: "qtpa-help" }, t("creds.loginUrl") + ": " + loginUrl)) : null,
          (loginError && loginError !== "not-available") ? H("p", { className: "qtpa-error-text", role: "alert" }, loginError) : null,
          H("div", { className: "qtpa-row" },
            H("button", { type: "button", className: "qtpa-btn qtpa-btn-primary", disabled: !!action.busy || pending || unsupported, onClick: startLogin },
              action.busy === "login" ? t("creds.loggingIn") : t("creds.login")),
            pending ? H("button", { type: "button", className: "qtpa-btn", disabled: !!action.busy, onClick: cancelLogin }, t("creds.loginCancel")) : null,
            (authMode !== "none" || consoleCred.configured === true) ? H("button", { type: "button", className: "qtpa-btn qtpa-btn-danger", disabled: !!action.busy || pending, onClick: logout }, t("creds.logout")) : null
          )
        ),
        H(Section, { title: t("creds.akskTitle"), desc: t("creds.akskDesc") },
          H("form", { className: "qtpa-stack", style: { gap: 8 }, onSubmit: saveAksk, noValidate: true },
            H("label", { className: "qtpa-label", htmlFor: akUid + "-ak" },
              H("span", { className: "qtpa-label-text" }, t("creds.akLabel")),
              H("input", { id: akUid + "-ak", type: "password", className: "qtpa-input", value: akDraft, autoComplete: "off", spellCheck: false, placeholder: "LTAI...", onChange: function (event) { setAkDraft(event && event.target ? event.target.value : ""); } })
            ),
            H("label", { className: "qtpa-label", htmlFor: akUid + "-sk" },
              H("span", { className: "qtpa-label-text" }, t("creds.skLabel")),
              H("input", { id: akUid + "-sk", type: "password", className: "qtpa-input", value: skDraft, autoComplete: "off", spellCheck: false, placeholder: "••••••••", onChange: function (event) { setSkDraft(event && event.target ? event.target.value : ""); } })
            ),
            H("div", { className: "qtpa-row" },
              H("button", { type: "submit", className: "qtpa-btn qtpa-btn-primary", disabled: !!action.busy || !akDraft.trim() || !skDraft.trim() },
                action.busy === "aksk-save" ? t("common.saving") : t("creds.akskSave")),
              H("button", { type: "button", className: "qtpa-btn qtpa-btn-danger", disabled: !!action.busy, onClick: removeAksk },
                action.busy === "aksk-remove" ? t("common.saving") : t("creds.akskRemove"))
            )
          ),
          H("p", { className: "qtpa-help" }, t("creds.secretNote"))
        )
      );
    }

    // ── Models tab ───────────────────────────────────────────────────────────────────────────
    function ModelsTab(props) {
      var status = props.status || {};
      var lang = props.lang;
      var t = props.t;
      var store = props.store;
      var api = props.api;
      var action = useAction(t);
      var provider = obj(status.provider);
      var registered = provider.registered === true;
      var source = str(provider.catalogSource);
      var sourceKey = source === "builtin" ? "models.sourceBuiltin" : (source === "live" ? "models.sourceLive" : (source === "cache" ? "models.sourceCache" : ""));
      var allModels = arr(status.models);
      var enabledCount = allModels.filter(function (m) { return obj(m).enabled !== false; }).length;
      var hiddenCount = allModels.length - enabledCount;
      var visibilityBusyState = React.useState(false);
      var visibilityBusy = visibilityBusyState[0]; var setVisibilityBusy = visibilityBusyState[1];
      var visibilityBusyRef = React.useRef(false);
      var visibilityNoticeState = React.useState(null);
      var visibilityNotice = visibilityNoticeState[0]; var setVisibilityNotice = visibilityNoticeState[1];
      var aliveRef = React.useRef(true);
      React.useEffect(function () { aliveRef.current = true; return function () { aliveRef.current = false; }; }, []);
      var saveModels = function (patch, successText) {
        if (visibilityBusy || visibilityBusyRef.current) return;
        visibilityBusyRef.current = true;
        setVisibilityBusy(true);
        setVisibilityNotice(null);
        api.saveModels(patch).then(function (res) {
          if (!aliveRef.current) return;
          if (!store.adopt(res)) store.reload();
          setVisibilityNotice({ kind: "success", text: successText || t("models.visibilityDone") });
        }).catch(function (err) {
          if (aliveRef.current) setVisibilityNotice({ kind: "error", text: errorText(err, t) });
        }).then(function () { visibilityBusyRef.current = false; if (aliveRef.current) setVisibilityBusy(false); });
      };
      var toggleModel = function (id, nextEnabled) { saveModels({ id: id, enabled: nextEnabled === true }); };
      var rows = [
        { key: "provider", label: t("models.provider"), value: str(provider.displayName) || str(provider.id) || "—" },
        { key: "id", label: t("models.providerId"), value: str(provider.id) || "—" },
        { key: "registered", label: t("models.registered"), value: registered ? H(Chip, { tone: "success" }, t("models.registered")) : H(Chip, { tone: "warn" }, t("models.unregistered")) },
        { key: "count", label: t("models.modelsCount"), value: fmtNum(provider.models, lang) + (allModels.length ? " · " + t("models.visibilityCount", { enabled: fmtNum(enabledCount, lang), total: fmtNum(allModels.length, lang) }) : "") },
        { key: "source", label: t("models.catalogSource"), value: sourceKey ? t(sourceKey) + " (" + source + ")" : (source || "—") },
        { key: "synced", label: t("models.syncedAt"), value: fmtTime(provider.catalogSyncedAt, lang) },
        { key: "endpoint", label: t("models.endpoint"), value: str(provider.endpoint) || "—" },
        { key: "site", label: t("models.site"), value: str(provider.site) || "—" },
        { key: "siteReason", label: t("models.siteReason"), value: str(provider.siteReason) || "—" }
      ];
      if (str(provider.catalogError)) {
        rows.push({ key: "catalogError", label: t("models.catalogError"), value: H("span", { className: "qtpa-error-text" }, str(provider.catalogError)) });
      }
      var refreshModels = function () {
        action.run("models", function () {
          return api.refresh("models").then(function (res) {
            if (!store.adopt(res)) return store.reload().then(function () { return res; });
            return res;
          });
        }, function (res) {
          var failed = arr(res && res.refreshFailed);
          var errors = obj(res && res.refreshErrors);
          if (failed.indexOf("models") !== -1 || errors.models) {
            throw { code: "REFRESH_FAILED", message: t("models.refreshFailed", { detail: str(errors.models) || "models" }) };
          }
          return t("models.refreshDone");
        });
      };
      return H(FRAGMENT, null,
        H(Notice, { notice: action.notice }),
        H(Notice, { notice: visibilityNotice }),
        H(Section, { title: t("models.title"), desc: t("models.desc"),
          actions: H("button", { type: "button", className: "qtpa-btn qtpa-btn-primary", disabled: !!action.busy, onClick: refreshModels },
            action.busy === "models" ? t("models.refreshing") : t("models.refresh"))
        },
          !registered ? H("p", { className: "qtpa-notice qtpa-notice-warn", role: "status" }, t("models.unregisteredHint")) : null,
          rows.length ? H(Kv, { rows: rows }) : H("p", { className: "qtpa-desc" }, t("models.noData")),
          H("p", { className: "qtpa-help" }, "GET /qwen-token-plan-allin/status · POST /refresh { scope: \"models\" }")
        ),
        H(Section, { title: t("models.visibilityTitle"), desc: t("models.visibilityDesc"),
          actions: allModels.length ? H(FRAGMENT, null,
            H(Chip, { tone: hiddenCount ? "warn" : "", title: t("models.visibilityCount", { enabled: enabledCount, total: allModels.length }) }, t("models.visibilityHidden", { n: fmtNum(hiddenCount, lang) })),
            H("button", { type: "button", className: "qtpa-btn qtpa-btn-sm", disabled: visibilityBusy || hiddenCount === 0, onClick: function () { saveModels({ action: "reset" }); } }, t("models.showAll")),
            H("button", { type: "button", className: "qtpa-btn qtpa-btn-sm", disabled: visibilityBusy || enabledCount === 0, onClick: function () {
              var disabledIds = allModels.map(function (m) { return obj(m).id; }).filter(function (id) { return id && id !== "auto"; });
              if (disabledIds.length === 0) return;
              saveModels({ disabled: disabledIds });
            } }, t("models.hideAll"))
          ) : null
        },
          (allModels.length > 0 && enabledCount === 0) ? H("p", { className: "qtpa-notice qtpa-notice-warn", role: "status" }, t("models.noneVisibleWarn")) : null,
          allModels.length ? H("div", { className: "qtpa-stack", style: { gap: 6 } }, allModels.map(function (item) {
            var m = obj(item);
            var id = str(m.id);
            var enabled = m.enabled !== false;
            return H("div", { key: id, className: "qtpa-model-row" },
              H("div", { className: "qtpa-switch-copy" },
                H("span", { className: "qtpa-switch-title" }, str(m.name) || id) ,
                H("span", { className: "qtpa-desc" }, H("code", null, id), str(m.description) ? " · " + str(m.description) : "")
              ),
              H("div", { className: "qtpa-model-row-side" },
                H(Chip, { tone: enabled ? "success" : "" }, enabled ? t("models.visible") : t("models.hidden")),
                H(Switch, { checked: enabled, disabled: visibilityBusy, label: t("models.visibilityToggle", { id: id }), onChange: function (next) { toggleModel(id, next); } })
              )
            );
          })) : H("p", { className: "qtpa-desc" }, t("models.empty")),
          H("p", { className: "qtpa-help" }, "POST /qwen-token-plan-allin/models { id, enabled } · { action: \"reset\" } · { disabled: [...] }")
        )
      );
    }

    // ── Budget & policy tab ──────────────────────────────────────────────────────────────────
    var KNOWN_BUDGET_KEYS = ["image_generation", "tts", "asr", "search_pro", "vertical_search", "webfetch", "code_interpreter"];
    function budgetKeys(budgets) {
      var raw = obj(budgets);
      var keys = KNOWN_BUDGET_KEYS.slice();
      Object.keys(raw).forEach(function (key) { if (keys.indexOf(key) === -1) keys.push(key); });
      return keys;
    }
    function budgetStrings(budgets) {
      var raw = obj(budgets);
      var out = {};
      budgetKeys(raw).forEach(function (key) {
        var value = raw[key];
        out[key] = value === null || value === undefined ? "" : String(value);
      });
      return out;
    }
    function policyFormState(policy) {
      var p = obj(policy);
      return {
        overage: p.allowOverage === true || p.harnessPolicy === "allow-overage",
        pauseCredits: p.pauseCredits === true,
        pauseHarness: p.pauseHarness === true,
        budgets: budgetStrings(p.budgets)
      };
    }
    function PolicyTab(props) {
      var status = props.status || {};
      var t = props.t;
      var lang = props.lang || "zh";
      var policy = obj(status.policy);
      var saveConfig = props.saveConfig;
      var saving = props.saving === true;
      var reloading = props.reloading === true;
      var busy = saving || reloading;
      var uid = useUid("qtpa-budget");
      var serverKey = JSON.stringify([policy.harnessPolicy, policy.allowOverage, policy.pauseCredits, policy.pauseHarness, policy.budgets || {}]);
      var formState = React.useState(function () { return policyFormState(policy); });
      var form = formState[0]; var setForm = formState[1];
      var dirtyState = React.useState(false);
      var dirty = dirtyState[0]; var setDirty = dirtyState[1];
      var dirtyRef = React.useRef(false);
      var localNoticeState = React.useState(null);
      var localNotice = localNoticeState[0]; var setLocalNotice = localNoticeState[1];
      React.useEffect(function () {
        if (!dirtyRef.current) setForm(policyFormState(policy));
      }, [serverKey]);
      var update = function (patch) {
        dirtyRef.current = true; setDirty(true); setLocalNotice(null);
        setForm(function (prev) { return Object.assign({}, prev, patch); });
      };
      var setBudget = function (key, value) {
        dirtyRef.current = true; setDirty(true); setLocalNotice(null);
        setForm(function (prev) {
          var next = Object.assign({}, prev.budgets);
          next[key] = value;
          return Object.assign({}, prev, { budgets: next });
        });
      };
      var discard = function () {
        dirtyRef.current = false; setDirty(false); setLocalNotice(null);
        setForm(policyFormState(policy));
      };
      var save = function (event) {
        if (event && typeof event.preventDefault === "function") event.preventDefault();
        if (busy) return;
        var serverBudgets = obj(policy.budgets);
        var keys = budgetKeys(serverBudgets);
        var parsed = {};
        var bad = [];
        keys.forEach(function (key) {
          var raw = String(form.budgets[key] === undefined || form.budgets[key] === null ? "" : form.budgets[key]).trim();
          if (raw === "") {
            if (Object.prototype.hasOwnProperty.call(serverBudgets, key)) bad.push(key);
            return;
          }
          var n = Number(raw);
          if (!isFinite(n) || n < 0) { bad.push(key); return; }
          parsed[key] = n;
        });
        if (bad.length) {
          setLocalNotice({ kind: "error", text: t("policy.budgetInvalid", { items: bad.join(", ") }) });
          return;
        }
        var overage = !!form.overage;
        var patch = {
          harnessPolicy: overage ? "allow-overage" : "free-only",
          allowOverage: overage,
          pauseCredits: !!form.pauseCredits,
          pauseHarness: !!form.pauseHarness,
          budgets: parsed
        };
        Promise.resolve(saveConfig(patch)).then(function (ok) {
          if (ok) {
            dirtyRef.current = false;
            setDirty(false);
            setLocalNotice(null);
            setForm(policyFormState(Object.assign({}, policy, patch)));
          }
        });
      };
      var keys = budgetKeys(policy.budgets);
      var usageBudgets = arr(obj(status.usage).budgets);
      var usageByKey = {};
      usageBudgets.forEach(function (row) { if (row && row.key) usageByKey[row.key] = row; });
      return H(FRAGMENT, null,
        H(Notice, { notice: localNotice }),
        H(Section, { title: t("policy.title"), desc: t("policy.desc"),
          actions: H(FRAGMENT, null,
            H(Chip, { tone: "brand" }, t("policy.harnessPolicyNow", { value: str(policy.harnessPolicy) || "—" })),
            H(Chip, { tone: "" }, t("policy.allowOverageNow", { value: policy.allowOverage === true ? t("common.yes") : t("common.no") })),
            dirty ? H(Chip, { tone: "warn" }, t("policy.dirty")) : null,
            policy.pauseCredits === true ? H(Chip, { tone: "warn" }, t("policy.pauseCredits") + " · " + t("policy.pausedBadge")) : null,
            policy.pauseHarness === true ? H(Chip, { tone: "warn" }, t("policy.pauseHarness") + " · " + t("policy.pausedBadge")) : null
          )
        },
          H("form", { className: "qtpa-stack", style: { gap: 10 }, onSubmit: save, noValidate: true },
            H(Section, { title: t("policy.harnessPolicy") },
              H(SwitchRow, { title: t("policy.overageTitle"), desc: form.overage ? t("policy.allowOverageDesc") : t("policy.freeOnlyDesc"), checked: form.overage, disabled: busy, onChange: function (next) { update({ overage: !!next }); } }),
              form.overage ? H("p", { className: "qtpa-notice qtpa-notice-warn", role: "status" }, t("policy.overageWarn")) : null
            ),
            H(Section, { title: t("policy.pauseCredits") },
              H(SwitchRow, { title: t("policy.pauseCredits"), desc: t("policy.pauseCreditsDesc"), checked: !!form.pauseCredits, disabled: busy, onChange: function (next) { update({ pauseCredits: !!next }); } })
            ),
            H(Section, { title: t("policy.pauseHarness") },
              H(SwitchRow, { title: t("policy.pauseHarness"), desc: t("policy.pauseHarnessDesc"), checked: !!form.pauseHarness, disabled: busy, onChange: function (next) { update({ pauseHarness: !!next }); } })
            ),
            H(Section, { title: t("policy.budgetsTitle"), desc: t("policy.budgetsDesc") },
              H("div", { className: "qtpa-stack", style: { gap: 8 } }, keys.map(function (key) {
                var label = KNOWN_BUDGET_KEYS.indexOf(key) !== -1 ? t("policy.budget." + key) : key;
                var inputId = uid + "-" + key;
                var usedRow = usageByKey[key];
                return H("label", { key: key, className: "qtpa-label", htmlFor: inputId },
                  H("span", { className: "qtpa-label-text" }, label),
                  H("input", {
                    id: inputId, type: "number", min: 0, step: 1, inputMode: "decimal", className: "qtpa-input",
                    value: form.budgets[key] === undefined ? "" : form.budgets[key], disabled: busy,
                    onChange: function (event) { setBudget(key, event && event.target ? event.target.value : ""); }
                  }),
                  usedRow ? H("span", { className: "qtpa-help qtpa-budget-used" + (usedRow.exceeded && usedRow.enforced !== false ? " qtpa-budget-exceeded" : "") },
                    usedRow.exceeded && usedRow.enforced !== false ? t("policy.budgetExhausted", { used: fmtNum(usedRow.used, lang || "zh"), limit: fmtNum(usedRow.limit, lang || "zh"), unit: str(usedRow.unit) })
                      : t("policy.budgetUsed", { used: fmtNum(usedRow.used, lang || "zh"), limit: fmtNum(usedRow.limit, lang || "zh"), unit: str(usedRow.unit) })
                  ) : null
                );
              }))
            ),
            H("p", { className: "qtpa-help" }, t("policy.reloadHint")),
            H("div", { className: "qtpa-row" },
              H("button", { type: "submit", className: "qtpa-btn qtpa-btn-primary", disabled: busy }, saving ? t("policy.saving") : t("policy.save")),
              dirty ? H("button", { type: "button", className: "qtpa-btn", disabled: busy, onClick: discard }, t("policy.discard")) : null
            )
          )
        )
      );
    }

    // ── Harness benefits tab ──────────────────────────────────────────────────────────────────
    function HarnessTab(props) {
      var status = props.status || {};
      var lang = props.lang;
      var t = props.t;
      var mcp = obj(status.mcp);
      var creds = obj(status.credentials);
      var paygConfigured = obj(creds.payg).configured === true;
      var keyPresent = typeof mcp.keyPresent === "boolean" ? mcp.keyPresent : paygConfigured;
      var reason = str(mcp.reason);
      var HARNESS_REASON_KEYS = {
        "off": "harness.reason.off",
        "paused": "harness.reason.paused",
        "no-manager": "harness.reason.no-manager",
        "missing-key": "harness.reason.no-key",
        "no-key": "harness.reason.no-key",
        "mounted": "harness.reason.ok",
        "ok": "harness.reason.ok",
        "none-mounted": "harness.reason.none-mounted",
        "team-unsupported": "harness.reason.team-unsupported",
        "plan-ineligible": "harness.reason.plan-ineligible",
        "init-failed": "harness.reason.init-failed"
      };
      var reasonKey = Object.prototype.hasOwnProperty.call(HARNESS_REASON_KEYS, reason) ? HARNESS_REASON_KEYS[reason] : "";
      var enabled = mcp.enabled === true ? "yes" : (mcp.enabled === false ? "no" : "unknown");
      var serverMode = str(mcp.toolLoading) === "eager" ? "eager" : "on-demand";
      var modeState = React.useState(serverMode);
      var mode = modeState[0]; var setMode = modeState[1];
      var busy = props.saving === true || props.reloading === true;
      React.useEffect(function () { setMode(serverMode); }, [serverMode]);
      var saveMode = function () {
        if (busy || typeof props.saveConfig !== "function") return;
        Promise.resolve(props.saveConfig({ mcpToolLoading: mode }));
      };
      var servers = arr(mcp.servers);
      var customRaw = mcp.customServers || mcp.extraServers || status.extraMcpServers || obj(status.policy).extraMcpServers;
      var customList = arr(customRaw).map(function (entry) {
        var c = obj(entry);
        var url = redactUrlSecrets(str(c.url));
        return { name: str(c.name) || str(c.service) || "—", url: url || "—", paid: c.paid === true, enabled: c.enabled !== false, budget: c.budget };
      });
      var infoRows = [
        { key: "enabled", label: t("harness.enabled"), value: enabled === "yes" ? H(Chip, { tone: "success" }, t("common.enabled")) : (enabled === "no" ? H(Chip, { tone: "warn" }, t("common.disabled")) : "—") },
        { key: "reason", label: t("harness.reason"), value: reasonKey ? t(reasonKey) + (reason ? " (" + reason + ")" : "") : (reason || "—") },
        { key: "key", label: t("harness.keyPresent"), value: keyPresent ? H(Chip, { tone: "success" }, t("harness.keyPresent")) : H(Chip, { tone: "warn" }, t("harness.keyMissing")) },
        { key: "toolLoading", label: t("harness.toolLoading"), value: mode === "eager" ? t("harness.eager") : t("harness.onDemand") }
      ];
      return H(FRAGMENT, null,
        H(Section, { title: t("harness.title"), desc: t("harness.desc") },
          H(Kv, { rows: infoRows }),
          !keyPresent ? H("p", { className: "qtpa-notice qtpa-notice-warn", role: "status" }, t("harness.noKeyHint")) : null
        ),
        H(Section, { title: t("harness.toolLoadingTitle"), desc: t("harness.toolLoadingDesc") },
          H("label", { className: "qtpa-label", htmlFor: "qtpa-mcp-loading-mode" },
            H("span", { className: "qtpa-label-text" }, t("harness.toolLoading")),
            H("select", { id: "qtpa-mcp-loading-mode", className: "qtpa-input", value: mode, disabled: busy, onChange: function (event) { setMode(event && event.target && event.target.value === "eager" ? "eager" : "on-demand"); } },
              H("option", { value: "on-demand" }, t("harness.onDemand")),
              H("option", { value: "eager" }, t("harness.eager"))
            )
          ),
          H("div", { className: "qtpa-row" },
            H("button", { type: "button", className: "qtpa-btn qtpa-btn-primary", disabled: busy || mode === serverMode, onClick: saveMode }, busy ? t("common.saving") : t("harness.saveToolLoading"))
          )
        ),
        H(Section, { title: t("harness.serversTitle") },
          servers.length
            ? H("div", { className: "qtpa-table-wrap" }, H("table", { className: "qtpa-table" },
                H("thead", null, H("tr", null,
                  H("th", { scope: "col" }, t("harness.service")),
                  H("th", { scope: "col" }, t("harness.key")),
                  H("th", { scope: "col" }, t("harness.mounted")),
                  H("th", { scope: "col" }, t("harness.state")),
                  H("th", { scope: "col" }, t("harness.toolLoading"))
                )),
                H("tbody", null, servers.map(function (server, index) {
                  var item = obj(server);
                  var state = str(item.state) || "unknown";
                  var mounted = item.mounted === true;
                  var loading = str(item.toolLoading);
                  return H("tr", { key: str(item.service) || str(item.key) || String(index) },
                    H("td", null, str(item.service) || "—"),
                    H("td", null, str(item.key) || "—"),
                    H("td", null, H(Chip, { tone: mounted ? "success" : "" }, mounted ? t("harness.mountedYes") : t("harness.mountedNo"))),
                    H("td", null, H(Chip, { tone: harnessStateTone(state) }, harnessStateLabel(t, state))),
                    H("td", null, loading === "eager" ? t("harness.eager") : (loading === "on-demand" ? t("harness.onDemand") : "—"))
                  );
                }))
              ))
            : H("p", { className: "qtpa-desc" }, t("harness.empty"))
        ),
        H(Section, { title: t("harness.customTitle"), desc: t("harness.customDesc") },
          customList.length
            ? H("div", { className: "qtpa-stack", style: { gap: 6 } },
                H("span", { className: "qtpa-help" }, t("harness.customList") + " (" + customList.length + ")"),
                H("pre", { className: "qtpa-pre" }, JSON.stringify(customList, null, 2))
              )
            : H("p", { className: "qtpa-desc" }, t("harness.none"))
        )
      );
    }

    // ── Media defaults tab ───────────────────────────────────────────────────────────────────
    function withCurrent(options, current) {
      var out = options.slice();
      if (current && out.indexOf(current) === -1) out.push(current);
      return out;
    }
    function MediaTab(props) {
      var status = props.status || {};
      var t = props.t;
      var media = obj(status.media);
      var imageModels = arr(media.imageModels).filter(function (item) { return typeof item === "string" && item; });
      var videoModels = arr(media.videoModels).filter(function (item) { return typeof item === "string" && item; });
      var ttsModels = arr(media.ttsModels).filter(function (item) { return typeof item === "string" && item; });
      var asrModels = arr(media.asrModels).filter(function (item) { return typeof item === "string" && item; });
      var serverImage = str(media.defaultImageModel);
      var serverVideo = str(media.defaultVideoModel);
      var imageState = React.useState(serverImage);
      var image = imageState[0]; var setImage = imageState[1];
      var videoState = React.useState(serverVideo);
      var video = videoState[0]; var setVideo = videoState[1];
      var dirtyState = React.useState(false);
      var dirty = dirtyState[0]; var setDirty = dirtyState[1];
      var dirtyRef = React.useRef(false);
      var uid = useUid("qtpa-media");
      var busy = props.saving === true || props.reloading === true;
      React.useEffect(function () {
        if (!dirtyRef.current) { setImage(serverImage); setVideo(serverVideo); setDirty(false); }
      }, [serverImage, serverVideo]);
      var imageOptions = withCurrent(imageModels, image || serverImage);
      var videoOptions = withCurrent(videoModels, video || serverVideo);
      // Derive "unsaved changes" from the values instead of only setting a flag:
      // selecting a different model and then switching back clears the dirty marker
      // (and lets future server updates sync into the form again).
      var syncDirty = function (nextImage, nextVideo) {
        var next = nextImage !== serverImage || nextVideo !== serverVideo;
        dirtyRef.current = next;
        setDirty(next);
      };
      var saveDefaults = function (event) {
        if (event && typeof event.preventDefault === "function") event.preventDefault();
        if (busy || typeof props.saveConfig !== "function") return;
        var patch = {};
        if (image && image !== serverImage) patch.defaultImageModel = image;
        if (video && video !== serverVideo) patch.defaultVideoModel = video;
        if (!Object.keys(patch).length) return;
        Promise.resolve(props.saveConfig(patch)).then(function (ok) {
          if (ok) { dirtyRef.current = false; setDirty(false); }
        });
      };
      var renderSelect = function (id, value, options, setValue, labelText) {
        var input = options.length
          ? H("select", { id: id, className: "qtpa-input", value: value, disabled: busy, onChange: function (event) { setValue(event && event.target ? event.target.value : ""); } },
              options.map(function (model) { return H("option", { key: model, value: model }, model); }))
          : H("input", { id: id, type: "text", className: "qtpa-input", value: value, disabled: busy, placeholder: "—", onChange: function (event) { setValue(event && event.target ? event.target.value : ""); } });
        return H("label", { className: "qtpa-label", htmlFor: id },
          H("span", { className: "qtpa-label-text" }, labelText),
          input
        );
      };
      var listRows = [
        { key: "image", label: t("media.imageModels"), items: imageModels },
        { key: "video", label: t("media.videoModels"), items: videoModels },
        { key: "tts", label: t("media.ttsModels"), items: ttsModels },
        { key: "asr", label: t("media.asrModels"), items: asrModels }
      ];
      return H(FRAGMENT, null,
        H(Section, { title: t("media.title"), desc: t("media.desc"),
          actions: H(FRAGMENT, null,
            H(Chip, { tone: media.enabled === false ? "warn" : (media.enabled === true ? "success" : "") },
              t("media.enabled") + ": " + (media.enabled === false ? t("common.disabled") : (media.enabled === true ? t("common.enabled") : "—"))),
            dirty ? H(Chip, { tone: "warn" }, t("policy.dirty")) : null
          )
        },
          media.enabled === false ? H("p", { className: "qtpa-notice qtpa-notice-warn", role: "status" }, t("media.disabledHint")) : null,
          H("form", { className: "qtpa-stack", style: { gap: 10 }, onSubmit: saveDefaults, noValidate: true },
            H(Section, { title: t("media.defaults") },
              H("div", { className: "qtpa-stack", style: { gap: 8 } },
                renderSelect(uid + "-image", image, imageOptions, function (next) { setImage(next); syncDirty(next, video); }, t("media.defaultImageModel")),
                renderSelect(uid + "-video", video, videoOptions, function (next) { setVideo(next); syncDirty(image, next); }, t("media.defaultVideoModel"))
              ),
              H("p", { className: "qtpa-help" }, t("media.defaultsHint")),
              H("div", { className: "qtpa-row" },
                H("button", { type: "submit", className: "qtpa-btn qtpa-btn-primary", disabled: busy || !dirty }, busy ? t("common.saving") : t("media.saveDefaults"))
              )
            ),
            H(Section, { title: t("tabs.media") },
              listRows.map(function (row) {
                return H("div", { key: row.key, className: "qtpa-stack", style: { gap: 4 } },
                  H("span", { className: "qtpa-label-text" }, row.label),
                  H("div", { className: "qtpa-chips" },
                    row.items.length ? row.items.map(function (model) { return H(Chip, { key: model }, model); }) : H("span", { className: "qtpa-desc" }, t("media.empty"))
                  )
                );
              })
            )
          )
        )
      );
    }

    // ── Realtime voice tab ───────────────────────────────────────────────────────────────────
    function VoiceTab(props) {
      var status = props.status || {};
      var lang = props.lang;
      var t = props.t;
      var store = props.store;
      var api = props.api;
      var action = useAction(t);
      var rt = obj(status.realtime);
      var deps = obj(rt.deps);
      var baseDeps = ["websockets", "sounddevice", "certifi"];
      var depKeys = baseDeps.concat(Object.keys(deps).filter(function (key) { return baseDeps.indexOf(key) === -1; }));
      var missing = depKeys.filter(function (key) { return deps[key] === false; });
      var supported = rt.supported !== false;
      var running = rt.running === true;
      var noKey = obj(obj(status.credentials).tokenPlan).configured === false || obj(status.dev).noKey === true;
      var feedbackState = React.useState({ hint: "", error: "" });
      var feedback = feedbackState[0]; var setFeedback = feedbackState[1];
      var timersRef = React.useRef([]);
      React.useEffect(function () {
        return function () {
          timersRef.current.forEach(function (id) { clearTimeout(id); });
          timersRef.current = [];
        };
      }, []);
      var pollAfter = function () {
        timersRef.current.forEach(function (id) { clearTimeout(id); });
        timersRef.current = [2600, 4000, 6000, 9000].map(function (ms) { return setTimeout(function () { store.reload(); }, ms); });
      };
      var start = function () {
        if (action.busy || !supported || noKey) return;
        action.run("voice-start", function () {
          return api.voiceStart({}).then(function (res) {
            var next = obj(res && res.realtime);
            if ((res && res.ok === false) || next.supported === false) {
              var message = str(next.lastError) || t("voice.startFailed");
              setFeedback({ hint: str(next.hint), error: message });
              throw { code: "VOICE_START_FAILED", message: message };
            }
            setFeedback({ hint: "", error: "" });
            return res;
          });
        }, t("voice.started")).then(function (res) {
          store.reload();
          pollAfter();
        });
      };
      var stop = function () {
        if (action.busy) return;
        action.run("voice-stop", function () {
          return api.voiceStop().then(function (res) {
            var next = obj(res && res.realtime);
            if (res && res.ok === false) {
              var message = str(next.lastError) || t("voice.stopFailed");
              setFeedback({ hint: str(next.hint), error: message });
              throw { code: "VOICE_STOP_FAILED", message: message };
            }
            setFeedback({ hint: "", error: "" });
            return res;
          });
        }, t("voice.stoppedMsg")).then(function (res) {
          store.reload();
          pollAfter();
        });
      };
      var hint = str(rt.hint) || feedback.hint;
      var lastError = str(rt.lastError) || feedback.error;
      var rows = [
        { key: "supported", label: t("voice.supported"), value: supported ? H(Chip, { tone: "success" }, t("common.available")) : H(Chip, { tone: "warn" }, t("common.unavailable")) },
        { key: "running", label: t("voice.running"), value: running ? H(Chip, { tone: "success" }, t("voice.runningNow")) : H(Chip, null, t("voice.stopped")) },
        { key: "python", label: t("voice.python"), value: str(rt.python) || t("voice.pythonMissing") },
        { key: "pid", label: t("voice.pid"), value: rt.pid === null || rt.pid === undefined ? "—" : String(rt.pid) },
        { key: "startedAt", label: t("voice.startedAt"), value: fmtTime(rt.startedAt, lang) }
      ];
      return H(FRAGMENT, null,
        H(Notice, { notice: action.notice }),
        H(Section, { title: t("voice.title"), desc: t("voice.desc") },
          !supported ? H("p", { className: "qtpa-notice qtpa-notice-warn", role: "status" }, t("voice.unsupported") + (lastError ? " — " + lastError : "")) : null,
          H(Kv, { rows: rows }),
          H("div", { className: "qtpa-stack", style: { gap: 4 } },
            H("span", { className: "qtpa-label-text" }, t("voice.deps")),
            H("div", { className: "qtpa-chips" },
              depKeys.length ? depKeys.map(function (key) {
                var ok = deps[key] !== false;
                return H(Chip, { key: key, tone: ok ? "success" : "error" }, key + ": " + (ok ? t("voice.depOk") : t("voice.depMissing")));
              }) : H("span", { className: "qtpa-desc" }, "—")
            )
          ),
          missing.length ? H("p", { className: "qtpa-notice qtpa-notice-warn", role: "status" }, t("voice.pipHint")) : null,
          lastError && supported ? H("p", { className: "qtpa-error-text", role: "alert" }, t("voice.lastError") + ": " + lastError) : null,
          hint ? H("p", { className: "qtpa-help" }, t("voice.hint") + ": " + hint) : null,
          noKey && supported ? H("p", { className: "qtpa-notice qtpa-notice-warn", role: "status" }, t("voice.noKey")) : null,
          H("div", { className: "qtpa-row" },
            running
              ? H("button", { type: "button", className: "qtpa-btn qtpa-btn-danger", disabled: !!action.busy, onClick: stop }, action.busy === "voice-stop" ? t("voice.stopping") : t("voice.stop"))
              : H("button", { type: "button", className: "qtpa-btn qtpa-btn-primary", disabled: !!action.busy || !supported || noKey, onClick: start }, action.busy === "voice-start" ? t("voice.starting") : t("voice.start"))
          ),
          H("p", { className: "qtpa-help" }, t("voice.note"))
        )
      );
    }

    // ── Diagnostics / export tab ─────────────────────────────────────────────────────────────
    function DiagnosticsTab(props) {
      var status = props.status || {};
      var t = props.t;
      var diagnostics = obj(status.diagnostics);
      var checks = arr(diagnostics.checks);
      var warnings = arr(diagnostics.warnings);
      var conflicts = arr(diagnostics.conflicts);
      var dev = obj(status.dev);
      var copiedState = React.useState("");
      var copied = copiedState[0]; var setCopied = copiedState[1];
      var exportText = React.useMemo(function () {
        try { return JSON.stringify(redactForExport(status, ""), null, 2); } catch (_) { return "{}"; }
      }, [status]);
      var copy = function () {
        Promise.resolve(copyText(exportText)).then(function (ok) { setCopied(ok ? "ok" : "fail"); });
      };
      return H(FRAGMENT, null,
        H(Section, { title: t("diagnostics.title"), desc: t("diagnostics.desc") },
          H(Section, { title: t("diagnostics.checks") },
            checks.length
              ? H("div", { className: "qtpa-table-wrap" }, H("table", { className: "qtpa-table" },
                  H("thead", null, H("tr", null,
                    H("th", { scope: "col" }, t("diagnostics.check")),
                    H("th", { scope: "col" }, t("diagnostics.result")),
                    H("th", { scope: "col" }, t("diagnostics.detail"))
                  )),
                  H("tbody", null, checks.map(function (check, index) {
                    var item = obj(check);
                    return H("tr", { key: str(item.id) || String(index) },
                      H("td", null, H("div", null, str(item.label) || str(item.id) || "—"), str(item.id) ? H("div", { className: "qtpa-help" }, str(item.id)) : null),
                      H("td", null, item.ok === true ? H(Chip, { tone: "success" }, t("diagnostics.ok")) : (item.ok === false ? H(Chip, { tone: "error" }, t("diagnostics.fail")) : "—")),
                      H("td", null, str(item.detail) || "—")
                    );
                  }))
                ))
              : H("p", { className: "qtpa-desc" }, t("diagnostics.none"))
          ),
          H(Section, { title: t("overview.warningsTitle") + " / " + t("overview.conflictsTitle") },
            H(AlertList, { items: warnings, title: t("diagnostics.warnings"), tone: "warn" }),
            H(AlertList, { items: conflicts, title: t("diagnostics.conflicts"), tone: "error" }),
            (!warnings.length && !conflicts.length) ? H("p", { className: "qtpa-desc" }, t("diagnostics.none")) : null
          ),
          dev.noKey === true ? H(Section, { title: t("diagnostics.devTitle") },
            H("div", { className: "qtpa-chips" },
              H(Chip, { tone: "warn" }, t("diagnostics.noKey"))
            )
          ) : null,
          H(Section, { title: t("diagnostics.exportTitle"), desc: t("diagnostics.redacted"),
            actions: H(FRAGMENT, null,
              H("button", { type: "button", className: "qtpa-btn qtpa-btn-primary", onClick: copy }, t("diagnostics.copy")),
              copied === "ok" ? H("span", { className: "qtpa-ok-text", role: "status" }, t("diagnostics.copied")) : null,
              copied === "fail" ? H("span", { className: "qtpa-error-text", role: "alert" }, t("diagnostics.copyFailed")) : null
            )
          },
            H("pre", { className: "qtpa-pre", tabIndex: 0, "aria-label": t("diagnostics.exportTitle") }, exportText)
          )
        )
      );
    }

    // ── Config save helper: POST /config then poll /status while the plugin row reloads ──────
    function useConfigSaver(store, t) {
      var savingState = React.useState(false);
      var saving = savingState[0]; var setSaving = savingState[1];
      var reloadingState = React.useState(false);
      var reloading = reloadingState[0]; var setReloading = reloadingState[1];
      var noticeState = React.useState(null);
      var notice = noticeState[0]; var setNotice = noticeState[1];
      var mountedRef = React.useRef(true);
      var timerRef = React.useRef(null);
      var busyRef = React.useRef(false);
      var tRef = React.useRef(t);
      tRef.current = t;
      React.useEffect(function () {
        mountedRef.current = true;
        return function () {
          mountedRef.current = false;
          if (timerRef.current !== null) { clearTimeout(timerRef.current); timerRef.current = null; }
        };
      }, []);
      var save = React.useCallback(function (patch) {
        if (busyRef.current) return Promise.resolve(false);
        busyRef.current = true;
        setSaving(true);
        setNotice(null);
        return api.saveConfig(patch).then(function (res) {
          if (!mountedRef.current) return false;
          var needsReload = !res || res.reloading !== false;
          if (!needsReload) {
            setNotice({ kind: "success", text: tRef.current("policy.saved") });
            return store.reload().then(function () { return mountedRef.current; });
          }
          setNotice({ kind: "info", text: tRef.current("policy.savedReloading") });
          setReloading(true);
          return new Promise(function (resolve) {
            var attempts = 0;
            var poll = function () {
              if (!mountedRef.current) { resolve(false); return; }
              attempts += 1;
              api.status().then(function (data) {
                if (!mountedRef.current) { resolve(false); return; }
                store.setData(data);
                setReloading(false);
                setNotice({ kind: "success", text: tRef.current("policy.reloaded") });
                resolve(true);
              }).catch(function () {
                if (!mountedRef.current) { resolve(false); return; }
                if (attempts >= RELOAD_MAX_ATTEMPTS) {
                  setReloading(false);
                  setNotice({ kind: "warn", text: tRef.current("policy.reloadPending") });
                  resolve(false);
                  return;
                }
                timerRef.current = setTimeout(function () { timerRef.current = null; poll(); }, RELOAD_POLL_MS);
              });
            };
            timerRef.current = setTimeout(function () { timerRef.current = null; poll(); }, RELOAD_POLL_MS);
          });
        }).catch(function (err) {
          if (mountedRef.current) setNotice({ kind: "error", text: errorText(err, tRef.current) });
          return false;
        }).then(function (ok) {
          busyRef.current = false;
          if (mountedRef.current) setSaving(false);
          return !!ok;
        });
      }, [store]);
      return { save: save, saving: saving, reloading: reloading, notice: notice, setNotice: setNotice, busy: saving || reloading };
    }

    // ── Full panel (plugins.bundle.config) ───────────────────────────────────────────────────
    var TAB_KEYS = ["overview", "credentials", "models", "policy", "harness", "media", "voice", "diagnostics"];
    function Panel(props) {
      var ctx = props.ctx;
      var store = props.store;
      var lang = useLang(ctx);
      var t = React.useMemo(function () { return makeT(lang); }, [lang]);
      var snap = useStatus(store);
      var config = useConfigSaver(store, t);
      var tabState = React.useState("overview");
      var tab = tabState[0]; var setTab = tabState[1];
      var refreshState = React.useState(null);
      var refreshNotice = refreshState[0]; var setRefreshNotice = refreshState[1];
      var refreshingState = React.useState(false);
      var refreshing = refreshingState[0]; var setRefreshing = refreshingState[1];
      var refreshingRef = React.useRef(false);
      var mountedRef = React.useRef(true);
      React.useEffect(function () {
        mountedRef.current = true;
        return function () { mountedRef.current = false; };
      }, []);
      var data = snap.data;
      var status = data || {};
      var plugin = obj(status.plugin);
      var dev = obj(status.dev);
      var doRefresh = function () {
        if (refreshing || refreshingRef.current) return;
        refreshingRef.current = true;
        setRefreshing(true);
        setRefreshNotice(null);
        api.refresh("all").then(function (res) {
          if (!mountedRef.current) return;
          var failed = arr(res && res.refreshFailed);
          if (failed.length) {
            var labels = failed.map(function (scope) { return refreshScopeLabel(t, scope); });
            setRefreshNotice({ kind: "warn", text: t("panel.refreshPartial", { items: joinLocalized(labels, lang) }) });
          } else {
            setRefreshNotice({ kind: "success", text: t("panel.refreshDone") });
          }
          if (!store.adopt(res)) store.reload();
        }).catch(function (err) {
          if (mountedRef.current) setRefreshNotice({ kind: "error", text: errorText(err, t) });
        }).then(function () {
          refreshingRef.current = false;
          if (mountedRef.current) setRefreshing(false);
        });
      };
      var onTabKeyDown = function (event) {
        var idx = TAB_KEYS.indexOf(tab);
        var next = null;
        if (event.key === "ArrowRight") next = (idx + 1) % TAB_KEYS.length;
        else if (event.key === "ArrowLeft") next = (idx - 1 + TAB_KEYS.length) % TAB_KEYS.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = TAB_KEYS.length - 1;
        if (next === null) return;
        if (typeof event.preventDefault === "function") event.preventDefault();
        setTab(TAB_KEYS[next]);
        try {
          var el = typeof document !== "undefined" && typeof document.getElementById === "function" ? document.getElementById("qtpa-tab-" + TAB_KEYS[next]) : null;
          if (el && typeof el.focus === "function") el.focus();
        } catch (_) {}
      };
      if (props.view === "summary") {
        return H("div", { className: "qtpa-summary" }, t("app.summary"));
      }
      var shared = { status: status, lang: lang, t: t, store: store, api: api };
      var configProps = { saveConfig: config.save, saving: config.saving, reloading: config.reloading };
      var body = null;
      if (data) {
        if (tab === "overview") body = H(OverviewTab, shared);
        else if (tab === "credentials") body = H(CredentialsTab, shared);
        else if (tab === "models") body = H(ModelsTab, shared);
        else if (tab === "policy") body = H(PolicyTab, Object.assign({}, shared, configProps));
        else if (tab === "harness") body = H(HarnessTab, Object.assign({}, shared, configProps));
        else if (tab === "media") body = H(MediaTab, Object.assign({}, shared, configProps));
        else if (tab === "voice") body = H(VoiceTab, shared);
        else if (tab === "diagnostics") body = H(DiagnosticsTab, shared);
      }
      return H("section", { className: "qtpa-panel", "aria-label": t("app.name") },
        H("header", { className: "qtpa-header" },
          H("div", { className: "qtpa-header-main" },
            H("h3", { className: "qtpa-title" }, t("app.name")),
            H("p", { className: "qtpa-subtitle" }, t("app.tagline")),
            H("div", { className: "qtpa-chips" },
              str(plugin.version) ? H(Chip, null, t("panel.version", { version: str(plugin.version) })) : null,
              data ? H(Chip, { tone: snap.stale ? "warn" : "" }, t("panel.lastUpdated", { time: fmtTime(snap.updatedAt, lang) })) : null,
              snap.stale ? H(Chip, { tone: "warn" }, t("badge.stale")) : null,
              dev.noKey === true ? H(Chip, { tone: "warn" }, t("common.noKey")) : null,
              config.reloading ? H(Chip, { tone: "warn" }, t("policy.savedReloading")) : null
            )
          ),
          H("div", { className: "qtpa-header-actions" },
            H("span", { className: "qtpa-meta" }, t("panel.autoRefresh")),
            H("button", { type: "button", className: "qtpa-btn", disabled: refreshing, "aria-label": t("panel.refresh"), onClick: doRefresh },
              refreshing ? t("panel.refreshing") : t("panel.refresh"))
          )
        ),
        (snap.loading && !data) ? H("div", { className: "qtpa-loading", role: "status" }, H("span", { className: "qtpa-loading-dot", "aria-hidden": "true" }), t("panel.loading")) : null,
        snap.error ? H("div", { className: "qtpa-banner", role: "alert" },
          H("span", null, (snap.stale ? t("panel.staleError") : t("panel.loadError")) + " — " + errorText(snap.error, t)),
          H("button", { type: "button", className: "qtpa-btn qtpa-btn-sm", onClick: function () { store.reload(); } }, t("panel.retry"))
        ) : null,
        H(Notice, { notice: refreshNotice }),
        H(Notice, { notice: config.notice }),
        data ? H(FRAGMENT, null,
          H("div", { className: "qtpa-tabs", role: "tablist", "aria-label": t("panel.tabLabel") },
            TAB_KEYS.map(function (key) {
              var selected = key === tab;
              return H("button", {
                key: key, id: "qtpa-tab-" + key, type: "button", role: "tab", className: "qtpa-tab",
                "aria-selected": selected ? "true" : "false", "aria-controls": "qtpa-tabpanel",
                tabIndex: selected ? 0 : -1,
                onClick: function () { setTab(key); },
                onKeyDown: onTabKeyDown
              }, t("tabs." + key));
            })
          ),
          H("div", { className: "qtpa-tabpanel", id: "qtpa-tabpanel", role: "tabpanel", "aria-labelledby": "qtpa-tab-" + tab, tabIndex: -1 }, body)
        ) : null
      );
    }

    // ── Composer badge + summary popover (conversation.input.right/left/dock) ────────────────
    function quotaLine(item, lang) {
      var it = obj(item);
      var unit = str(it.unit);
      var remaining = isFiniteNumber(it.remaining) ? fmtNum(it.remaining, lang) : "—";
      var total = isFiniteNumber(it.total) ? fmtNum(it.total, lang) : "—";
      return remaining + " / " + total + (unit ? " " + unit : "");
    }
    // The composer badge is only meaningful while this plugin's provider is the
    // selected model for the conversation; otherwise stay hidden so the composer
    // does not show a permanent plan chip next to every other provider.
    var PROVIDER_ID = "qwen-token-plan-allin";
    function selectionOfState(snapshot) {
      var s = obj(snapshot);
      var current = obj(s.current);
      if (str(current.provider)) return current.provider;
      var next = obj(s.next);
      if (str(next.provider)) return next.provider;
      return "";
    }
    // Stable selector so hosts that resubscribe when the selector identity changes
    // do not churn subscriptions on every badge re-render/poll tick.
    function projectionModelProvider(value) { return selectionOfState(value); }
    function directoryStoreFor(ctx, sessionId) {
      if (!sessionId) return null;
      var models = null;
      try { models = ctx && typeof ctx.get === "function" ? ctx.get("modelDirectories") : null; } catch (_) { models = null; }
      if (!models && ctx && ctx.modelDirectories) models = ctx.modelDirectories;
      if (!models || typeof models.directoryFor !== "function") return null;
      try {
        var dir = models.directoryFor(sessionId);
        if (!dir) return null;
        if (dir.store && typeof dir.store.getSnapshot === "function" && typeof dir.store.subscribe === "function") return dir.store;
        if (typeof dir.getSnapshot === "function" && typeof dir.subscribe === "function") return dir;
      } catch (_) {}
      return null;
    }
    function useSelectedProvider(ctx, props) {
      var sessionId = props && props.sessionId ? props.sessionId : "";
      var storeRef = React.useRef(null);
      var state = React.useState("__unknown__");
      var provider = state[0]; var setProvider = state[1];
      var read = function () {
        var st = storeRef.current;
        if (!st) return "__unknown__";
        try { return selectionOfState(st.getSnapshot()); } catch (_) { return "__unknown__"; }
      };
      React.useEffect(function () {
        var st = directoryStoreFor(ctx, sessionId);
        storeRef.current = st;
        setProvider(read());
        if (!st || typeof st.subscribe !== "function") return undefined;
        var onChange = function () { setProvider(read()); };
        var off = null;
        try { off = st.subscribe(onChange); } catch (_) { off = null; }
        return function () {
          storeRef.current = null;
          try { if (typeof off === "function") off(); else if (off && typeof off.dispose === "function") off.dispose(); } catch (_) {}
        };
      }, [ctx, sessionId]);
      // Durable session projection fallback (works even without modelDirectories).
      var projected = "";
      try {
        if (props && typeof props.useProjection === "function") {
          projected = props.useProjection("modelSelection", projectionModelProvider) || "";
        }
      } catch (_) { projected = ""; }
      if (provider !== "__unknown__") return provider;
      if (projected) return projected;
      // No directory/projection available: keep the legacy behaviour only when the
      // host gave us neither source of truth (e.g. tests or older compositions).
      if (!sessionId) return "__unknown__";
      return "";
    }
    function BadgeEntry(props) {      var ctx = props.ctx;
      var store = props.store;
      var seat = str(props.seat);
      var lang = useLang(ctx);
      var t = React.useMemo(function () { return makeT(lang); }, [lang]);
      var snap = useStatus(store);
      var selectedProvider = useSelectedProvider(ctx, props);
      var openState = React.useState(false);
      var open = openState[0]; var setOpen = openState[1];
      var wrapRef = React.useRef(null);
      var btnRef = React.useRef(null);
      // Manual quota refresh from the summary: GET /status only reads the host memory;
      // POST /refresh re-queries the console gateway (usage/equities) and
      // returns the fresh status snapshot so the panel reflects it immediately.
      var refreshingState = React.useState(false);
      var refreshing = refreshingState[0]; var setRefreshing = refreshingState[1];
      var refreshingRef = React.useRef(false);
      var noticeState = React.useState(null);
      var refreshNotice = noticeState[0]; var setRefreshNotice = noticeState[1];
      var aliveRef = React.useRef(true);
      var uid = useUid("qtpa-badge");
      React.useEffect(function () {
        aliveRef.current = true;
        return function () { aliveRef.current = false; };
      }, []);
      // Reset the transient notice when the popover closes so stale success/error
      // text never greets the user the next time they open the summary.
      React.useEffect(function () {
        if (!open) setRefreshNotice(null);
      }, [open]);
      var doRefresh = function () {
        if (refreshing || refreshingRef.current) return;
        refreshingRef.current = true;
        setRefreshing(true);
        setRefreshNotice(null);
        api.refresh("all").then(function (res) {
          if (!aliveRef.current) return;
          var failed = arr(res && res.refreshFailed);
          if (!store.adopt(res)) store.reload();
          if (failed.length) {
            var detail = "";
            try {
              var errs = (res && res.refreshErrors) || {};
              var parts = [];
              for (var k in errs) { if (errs[k] && failed.indexOf(k) !== -1) parts.push(refreshScopeLabel(t, k) + ": " + String(errs[k])); }
              if (parts.length) detail = lang === "zh" ? "（" + parts.join("；") + "）" : " (" + parts.join("; ") + ")";
            } catch (_) {}
            var labels = failed.map(function (k) { return refreshScopeLabel(t, k); });
            setRefreshNotice({ kind: "warn", text: t("badge.refreshPartial", { items: joinLocalized(labels, lang) }) + detail });
          } else {
            setRefreshNotice({ kind: "success", text: t("badge.refreshDone", { time: fmtTime(Date.now(), lang) }) });
          }
        }).catch(function (err) {
          if (aliveRef.current) setRefreshNotice({ kind: "error", text: errorText(err, t) });
        }).then(function () {
          refreshingRef.current = false;
          if (aliveRef.current) setRefreshing(false);
        });
      };
      React.useEffect(function () {
        if (!open) return undefined;
        if (typeof document === "undefined" || typeof document.addEventListener !== "function") return undefined;
        var onKey = function (event) {
          if (event && event.key === "Escape") {
            setOpen(false);
            try { if (btnRef.current && typeof btnRef.current.focus === "function") btnRef.current.focus(); } catch (_) {}
          }
        };
        var onDown = function (event) {
          var node = wrapRef.current;
          if (node && typeof node.contains === "function" && event && !node.contains(event.target)) setOpen(false);
        };
        document.addEventListener("keydown", onKey, true);
        document.addEventListener("mousedown", onDown, true);
        document.addEventListener("touchstart", onDown, true);
        return function () {
          document.removeEventListener("keydown", onKey, true);
          document.removeEventListener("mousedown", onDown, true);
          document.removeEventListener("touchstart", onDown, true);
        };
      }, [open]);
      var toggle = function () {
        var next = !open;
        setOpen(next);
        if (next) store.reload();
      };
      var hasData = snap.data !== null && snap.data !== undefined;
      var data = snap.data || {};
      var tier = obj(data.tier);
      var usage = obj(data.usage);
      var credits = tier.credits && typeof tier.credits === "object" ? tier.credits : null;
      var equities = arr(usage.equities);
      // Legacy usage.serviceQuotas is ignored: only Token Plan benefit equities are shown.
      var hasCredits = credits !== null && typeof credits.remaining === "number";
      var creditsPct = hasCredits ? creditsRemainingPercent(credits) : null;
      var label;
      if (snap.error && !hasData) label = t("badge.error");
      else if (!hasData) label = t("badge.loading");
      else if (hasCredits) label = t("badge.creditsRemaining", { remaining: fmtCredits(credits.remaining, lang) }) + percentSuffix(creditsPct, lang);
      else if (str(tier.label)) label = str(tier.label);
      else label = t("badge.noData");
      var dot = snap.error ? " qtpa-badge-dot-error" : (hasData ? (str(tier.error) ? " qtpa-badge-dot-warn" : " qtpa-badge-dot-ok") : "");
      var alignRight = seat.indexOf("conversation.input.right") !== -1;
      var popoverClass = "qtpa-popover " + (alignRight ? "qtpa-popover-right" : "qtpa-popover-left");
      // Only show the badge for this plugin's provider; hide for every other model.
      if (selectedProvider !== "__unknown__" && selectedProvider !== PROVIDER_ID) return null;
      return H("div", { className: "qtpa-badge-wrap", ref: wrapRef },
        H("button", {
          type: "button", ref: btnRef, className: "qtpa-badge",
          "aria-haspopup": "dialog", "aria-expanded": open ? "true" : "false",
          "aria-controls": open ? uid + "-popover" : undefined,
          "aria-label": t("badge.ariaLabel"), title: t("badge.title"),
          onClick: toggle
        },
          H("span", { className: "qtpa-badge-dot" + dot, "aria-hidden": "true" }),
          H("span", { className: "qtpa-badge-text" }, label)
        ),
        open ? H("div", { className: popoverClass, id: uid + "-popover", role: "dialog", "aria-label": t("badge.popoverTitle") },
          H("div", { className: "qtpa-popover-title" },
            H("span", null, t("badge.popoverTitle")),
            H("span", { className: "qtpa-popover-title-actions" },
              snap.updatedAt ? H("span", { className: "qtpa-meta" }, fmtTime(snap.updatedAt, lang)) : null,
              H("button", {
                type: "button", className: "qtpa-btn qtpa-btn-sm qtpa-badge-refresh",
                "aria-label": t("badge.refresh"), title: t("badge.refresh"),
                disabled: refreshing || snap.loading,
                onClick: doRefresh
              }, refreshing ? t("badge.refreshing") : t("badge.refresh"))
            )
          ),
          refreshNotice ? H("div", { className: refreshNotice.kind === "error" ? "qtpa-banner" : "qtpa-help", role: refreshNotice.kind === "error" ? "alert" : "status", style: { marginBottom: 8 } }, refreshNotice.text) : null,
          snap.error ? H("div", { className: "qtpa-banner", role: "alert", style: { marginBottom: 8 } },
            H("span", null, errorText(snap.error, t)),
            H("button", { type: "button", className: "qtpa-btn qtpa-btn-sm", onClick: function () { store.reload(); } }, t("badge.retry"))
          ) : null,
          (snap.error && hasData) ? H("p", { className: "qtpa-help" }, t("badge.stale")) : null,
          (!hasData && !snap.error) ? H("p", { className: "qtpa-desc" }, t("badge.noDataHint")) : null,
          hasData ? H(FRAGMENT, null,
            H("div", { className: "qtpa-popover-row" },
              H("span", { className: "qtpa-popover-row-label" }, t("badge.plan")),
              H("span", { className: "qtpa-popover-row-value" }, str(tier.label) || str(tier.specCode) || "—")
            ),
            H("div", { className: "qtpa-popover-row" },
              H("span", { className: "qtpa-popover-row-label" }, t("overview.creditsRemaining")),
              H("span", { className: "qtpa-popover-row-value" }, credits ? H(FRAGMENT, null,
                fmtCredits(credits.remaining, lang) + (str(credits.unit) ? " " + str(credits.unit) : ""),
                creditsPct === null ? null : H("span", { className: "qtpa-quota-pct" }, percentSuffix(creditsPct, lang))
              ) : t("common.na"))
            ),
            creditsPct === null ? null : H("div", { className: "qtpa-popover-meter" },
              H(QuotaMeter, { percent: creditsPct, lang: lang, label: t("overview.creditsRemaining"), compact: true })
            ),
            credits && isFiniteNumber(credits.used) ? H("div", { className: "qtpa-popover-row" },
              H("span", { className: "qtpa-popover-row-label" }, t("overview.creditsUsed")),
              H("span", { className: "qtpa-popover-row-value" }, fmtCredits(credits.used, lang) + (str(credits.unit) ? " " + str(credits.unit) : ""))
            ) : null,
            credits ? H("div", { className: "qtpa-popover-row" },
              H("span", { className: "qtpa-popover-row-label" }, t("overview.source")),
              H("span", { className: "qtpa-popover-row-value" }, H(SourceChip, { source: str(tier.source) || "unknown", t: t }))
            ) : null,
            (str(tier.resetAt) && credits) ? H("div", { className: "qtpa-popover-row" },
              H("span", { className: "qtpa-popover-row-label" }, t("overview.resetAt")),
              H("span", { className: "qtpa-popover-row-value" }, fmtTime(tier.resetAt, lang))
            ) : null,
            str(tier.error) ? H("p", { className: "qtpa-error-text", role: "alert" }, str(tier.error)) : null,
            H("div", { className: "qtpa-popover-section" },
              H("div", { className: "qtpa-popover-row" },
                H("strong", { className: "qtpa-popover-row-label" }, t("badge.equityTitle") + " · " + equities.length),
                H("span", { className: "qtpa-meta" }, t("overview.equitiesLayer"))
              ),
              equities.length
                ? equities.map(function (item, index) {
                    var it = obj(item);
                    return H("div", { key: str(it.key) || String(index), className: "qtpa-popover-row" },
                      H("span", { className: "qtpa-popover-row-label" }, str(it.label) || str(it.key) || "—"),
                      H("span", { className: "qtpa-popover-row-value" }, quotaLine(it, lang))
                    );
                  })
                : H("p", { className: "qtpa-desc" }, t("badge.noEquity")),
            ),
            H("div", { className: "qtpa-popover-section" },
              H("p", { className: "qtpa-help" }, t("badge.openFull"))
            )
          ) : null
        ) : null
      );
    }

    // ── Lifecycle: everything is owned by ctx.effect and cleaned on unload ───────────────────
    function logWarn(ctx, message) {
      try {
        var logger = ctx && ctx.logger;
        if (logger && typeof logger.warn === "function") logger.warn(new Error("[qwen-token-plan-allin] " + message));
      } catch (_) {}
    }
    function runEffect(ctx, fn, label) {
      if (ctx && typeof ctx.effect === "function") return ctx.effect(fn, label);
      return fn();
    }
    function makePanelComponent(ctx, store) {
      return function PanelComponent(props) { return H(Panel, Object.assign({ ctx: ctx, store: store }, props)); };
    }
    function makeBadgeComponent(ctx, store, seat) {
      return function BadgeComponent(props) { return H(BadgeEntry, Object.assign({ ctx: ctx, store: store, seat: seat }, props)); };
    }
    function apply(ctx) {
      runEffect(ctx, function () {
        if (typeof document === "undefined" || !document.head || typeof document.createElement !== "function") return function () {};
        var style = null;
        try {
          style = document.createElement("style");
          style.dataset.plugin = PACKAGE_NAME;
          style.dataset.pluginCss = STYLE_ID;
          style.textContent = CSS_TEXT;
          document.head.appendChild(style);
        } catch (err) {
          logWarn(ctx, "style injection failed: " + (err && err.message ? err.message : String(err)));
          return function () {};
        }
        return function () {
          try { if (style && style.parentNode) style.parentNode.removeChild(style); } catch (_) {}
        };
      }, "qwen-token-plan-allin: styles");

      var slots = null;
      try { slots = ctx && typeof ctx.get === "function" ? ctx.get("slots") : null; } catch (_) { slots = null; }
      if (!slots && ctx && ctx.slots) slots = ctx.slots;
      if (!slots || typeof slots.inject !== "function" || typeof slots.register !== "function") {
        logWarn(ctx, "slots service unavailable; panel and badge are not mounted");
        return;
      }

      var store = createStatusStore();
      runEffect(ctx, function () {
        return function () { try { store.dispose(); } catch (_) {} };
      }, "qwen-token-plan-allin: status store");

      // Full panel: the key must be the bundle's package name.
      runEffect(ctx, function () {
        try {
          return slots.inject("plugins.bundle.config", function () {
            try {
              var dispose = slots.register({ name: "plugins.bundle.config", key: PACKAGE_NAME }, makePanelComponent(ctx, store));
              return typeof dispose === "function" ? dispose : function () {};
            } catch (err) {
              logWarn(ctx, "bundle config mount failed: " + (err && err.message ? err.message : String(err)));
              return function () {};
            }
          });
        } catch (err) {
          logWarn(ctx, "bundle config inject failed: " + (err && err.message ? err.message : String(err)));
          return function () {};
        }
      }, "qwen-token-plan-allin: bundle config");

      // Seat handover: only one seat is occupied at a time; the right slot is preferred when it
      // appears later, otherwise fall back to left, then dock. The disposer releases the seat.
      var seats = [
        { name: "conversation.input.right", order: 41 },
        { name: "conversation.input.left", order: 42 },
        { name: "conversation.input.dock", order: 42 }
      ];
      var live = null;
      for (var seatIndex = 0; seatIndex < seats.length; seatIndex += 1) {
        (function (seat, index) {
          runEffect(ctx, function () {
            try {
              return slots.inject(seat.name, function () {
                if (live !== null && live.index <= index) return function () {};
                if (live !== null) {
                  var previous = live;
                  live = null;
                  try { previous.dispose(); } catch (_) {}
                }
                try {
                  var dispose = slots.register({ name: seat.name, id: SLOT_ID, order: seat.order }, makeBadgeComponent(ctx, store, seat.name));
                  var release = typeof dispose === "function" ? dispose : function () {};
                  live = { index: index, name: seat.name, dispose: release };
                  return function () {
                    if (live !== null && live.index === index) live = null;
                    try { release(); } catch (_) {}
                  };
                } catch (err) {
                  live = null;
                  logWarn(ctx, "seat " + seat.name + " mount failed: " + (err && err.message ? err.message : String(err)));
                  return function () {};
                }
              });
            } catch (err) {
              logWarn(ctx, "seat " + seat.name + " inject failed: " + (err && err.message ? err.message : String(err)));
              return function () {};
            }
          }, "qwen-token-plan-allin: " + seat.name);
        })(seats[seatIndex], seatIndex);
      }
    }

    return { inject: ["slots"], apply: apply };
  }
});
