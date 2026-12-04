(function () {
  'use strict';

  var STORAGE_KEY = 'dopame_ghost_lang';

  var I18N = {
    zh: {
      pageTitle: 'Ghost 出版工作台 — Dopame OS',
      skipToMain: '跳至主内容',
      studioTitle: 'Ghost 出版工作台',
      studioSubtitle: '本地优先内容发布与运维中心 • SQLite + Ghost 6.81',
      primaryNavAria: '主导航',
      navHome: '公开博客',
      navAdmin: 'Ghost 后台',
      navStudio: '出版工作台',
      langSwitchAria: '语言切换',
      langBtnZhText: '中文',
      langBtnEnText: 'EN',
      langBtnZhAria: '切换到中文界面',
      langBtnEnAria: '切换到英文界面',
      statusStripAria: '运行状态摘要',
      setupBannerText: '请先在 Ghost 后台完成首次站长账号初始化，再使用发布和同步功能。',
      setupBannerAction: '前往初始化',
      featureTabsAria: '工作台功能模块',
      tabTemplates: '模板与图文发布',
      tabBranding: '品牌与主题色工作室',
      tabBackup: '备份导出与增量导入',
      tabHealth: '健康与 SQLite 监控',
      feat1Heading: '精选文章模板与一键图文发布器',
      feat1Desc: '从双语结构化写作模板出发，可选通过本地 Sharp 自动生成 1200×630 PNG 封面图并直接发布至 Ghost。',
      templateListAria: '精选文章模板列表',
      composerTitle: '文章编排与一键发布',
      labelPostTitle: '文章标题',
      phPostTitle: '输入文章标题或点击上方模板自动填充',
      labelPostTags: '标签（英文逗号分隔）',
      phPostTags: '工程复盘, Release',
      labelPostContent: '正文内容（支持 Markdown 或纯文本）',
      phPostContent: '输入 Markdown 正文内容...',
      labelPostStatus: '发布模式',
      optPublished: '立即发布到博客',
      optDraft: '保存为草稿',
      labelGenCover: '自动生成本地 PNG 封面图 (1200×630)',
      btnPublishPost: '一键发布到 Ghost',
      btnPublishing: '正在发布...',
      feat2Heading: '站点品牌与主题色实时调色板工作室',
      feat2Desc: '实时预览站点标题、简介与高对比度主题色，即时检测 WCAG 对比度并一键同步至 Ghost 线上设置。',
      btnReloadBranding: '从 Ghost 重新加载',
      brandingFormTitle: '站点身份与配色配置',
      labelSiteTitle: '站点标题',
      labelSiteDesc: '站点简介',
      labelAccentColor: '主题强调色 (Hex)',
      accentPickerAria: '选择主题强调色',
      curatedPalettesLabel: '精选高对比度主题色板',
      paletteGroupAria: '精选配色方案',
      wcagWhiteLabel: '白色文字置于主题色上',
      wcagLightLabel: '主题色文字置于浅色背景上',
      btnSaveBranding: '一键应用到 Ghost',
      btnSavingBranding: '正在同步...',
      btnViewBlog: '查看公开博客',
      brandingPreviewAria: '博客头部与卡片实时预览',
      previewHeading: '博客头部与文章卡片实时预览',
      previewKicker: '精选独立出版物',
      previewCta: '订阅更新',
      previewLink: '阅读最新一期 →',
      previewTag: '编辑精选',
      previewCardTitle: '本地优先内容架构实践笔记',
      previewCardExcerpt: '秒级冷启动、可控本地 SQLite 数据目录，以及跨全站实时同步的品牌视觉系统。',
      feat3Heading: '内容与会员备份导出与增量校验导入器',
      feat3Desc: '一键导出不含密钥与密码哈希的便携式 JSON 快照或 Markdown 归档，并支持安全校验与跳过已存在项的增量导入。',
      exportTitle: '一键便携式导出',
      exportDesc: '包含站点品牌配置、全部文章、页面、标签与会员列表；绝不导出管理员密码哈希、会话或 API 密钥。',
      btnExportJson: '下载 JSON 完整快照 (.json)',
      btnExportMd: '下载 Markdown 可读归档 (.md)',
      btnLoadSnapshot: '载入当前实时快照到右侧编辑器',
      importTitle: 'JSON 校验器与增量导入器',
      labelBackupFile: '上传本地备份 JSON 文件',
      labelBackupJson: '备份 JSON 内容 (dopame-ghost-backup/v1)',
      phBackupJson: '{"schema":"dopame-ghost-backup/v1","tags":[],"pages":[],"posts":[],"members":[]}',
      btnValidateBackup: '校验并预演导入',
      btnImportBackup: '执行增量导入',
      feat4Heading: 'Ghost 与 bun:sqlite 实时健康与存储监控',
      feat4Desc: '实时查看 Ghost 进程状态、动态端口、PID、SQLite 表与迁移计数、本地图片磁盘占用、最近 50 行日志，并支持零数据丢失优雅重启。',
      labelAutoRefresh: '每 5 秒自动刷新',
      btnRefreshNow: '立即刷新',
      btnRestartGhost: '优雅重启 Ghost',
      btnRestarting: '正在优雅重启...',
      metricsGridAria: '实时运行指标',
      metricStatus: '运行状态',
      metricProc: '进程与端口',
      metricDb: 'SQLite 数据库',
      metricEntities: '内容与会员统计',
      metricImages: '本地图片存储',
      metricBoot: '最近启动耗时',
      logsTitle: 'Ghost 最近运行日志（最新 50 行）',
      logViewerAria: 'Ghost 运行日志输出',
      footerCredit: 'Ghost 6.81（MIT 协议）• Dopame OS 本地优先出版版',
      footerStack: '由 Bun + bun:sqlite + Sharp 驱动',
      statusReady: '运行正常',
      statusStarting: '启动中',
      statusError: '异常',
      setupDoneLabel: '站长初始化已完成',
      setupPendingLabel: '等待首次初始化',
      wcagAaa: 'AAA 极佳',
      wcagAa: 'AA 合格',
      wcagLow: '对比度偏低',
      msgPublishOk: '文章已成功同步至 Ghost：',
      linkViewPost: '打开公开文章页',
      linkOpenEditor: '在 Ghost 编辑器打开',
      msgBrandingOk: '站点品牌与主题色已成功同步至 Ghost 实时生效。',
      msgBrandingLoaded: '已从 Ghost 加载最新站点品牌配置。',
      msgExportJsonOk: 'JSON 快照已导出（共 {posts} 篇文章、{pages} 个页面、{tags} 个标签、{members} 位会员）。',
      msgExportMdOk: 'Markdown 归档文件已生成并开始下载。',
      msgSnapshotLoaded: '已载入实时快照至编辑器，可直接点击“校验并预演导入”或修改后执行增量导入。',
      msgJsonInvalid: 'JSON 解析失败：请检查输入格式是否为合法 JSON 对象。',
      msgDryRunOk: '校验通过（预演模式，未写入数据）',
      msgImportOk: '增量导入完成（已自动跳过重复 slug 与 email）',
      tblEntity: '数据类型',
      tblCreated: '新增',
      tblSkipped: '跳过（已存在）',
      entTags: '标签',
      entPages: '页面',
      entPosts: '文章',
      entMembers: '会员',
      msgRestartOk: 'Ghost 优雅重启成功：旧 PID {oldPid} → 新 PID {newPid}，耗时 {ms}ms，SQLite 数据零丢失。',
      pillPostsFmt: '{posts} 篇文章 • {pages} 页面 • {tags} 标签 • {members} 会员',
      pillDbFmt: 'SQLite: {tables} 表 / {migrations} 迁移',
      dbSchemaFmt: '{tables} 张表 • {migrations} 条迁移',
      entitiesDetailFmt: '{posts} 文章 / {pages} 页面 / {tags} 标签 / {members} 会员',
      imagesCountFmt: '{count} 个文件',
      uptimeFmt: '端口 {port} • 运行 {uptime}',
      updatedAtFmt: '更新于 {time}',
    },
    en: {
      pageTitle: 'Ghost Publishing Studio — Dopame OS',
      skipToMain: 'Skip to main content',
      studioTitle: 'Ghost Publishing Studio',
      studioSubtitle: 'Local-First Editorial Workspace • SQLite + Ghost 6.81',
      primaryNavAria: 'Primary navigation',
      navHome: 'Public Blog',
      navAdmin: 'Ghost Admin',
      navStudio: 'Publishing Studio',
      langSwitchAria: 'Language switcher',
      langBtnZhText: 'ZH',
      langBtnEnText: 'EN',
      langBtnZhAria: 'Switch language to Chinese',
      langBtnEnAria: 'English (current language)',
      statusStripAria: 'Runtime status summary',
      setupBannerText: 'Complete initial Ghost owner setup before publishing or syncing settings.',
      setupBannerAction: 'Open Ghost Setup',
      featureTabsAria: 'Studio workspace modules',
      tabTemplates: 'Templates & Publisher',
      tabBranding: 'Branding & Accent Studio',
      tabBackup: 'Backup & JSON Importer',
      tabHealth: 'Health & SQLite Monitor',
      feat1Heading: 'Curated Post Templates & 1-Click Illustrated Publisher',
      feat1Desc: 'Start from a structured bilingual editorial blueprint, optionally generate a local 1200x630 PNG cover image via Sharp, and publish directly into Ghost.',
      templateListAria: 'Curated editorial templates',
      composerTitle: 'Post Composer & 1-Click Publisher',
      labelPostTitle: 'Post Title',
      phPostTitle: 'Enter a post title or pick a template above',
      labelPostTags: 'Tags (comma separated)',
      phPostTags: 'Engineering, Release',
      labelPostContent: 'Content (Markdown or plain text)',
      phPostContent: 'Write Markdown content...',
      labelPostStatus: 'Publish Mode',
      optPublished: 'Publish immediately',
      optDraft: 'Save as draft',
      labelGenCover: 'Auto-generate local PNG cover image (1200x630)',
      btnPublishPost: 'Publish to Ghost',
      btnPublishing: 'Publishing...',
      feat2Heading: 'Site Branding & Accent Color Live Palette Studio',
      feat2Desc: 'Preview your publication title, description, and high-contrast accent palettes with live WCAG contrast ratios, then sync to Ghost in one click.',
      btnReloadBranding: 'Reload from Ghost',
      brandingFormTitle: 'Publication Identity & Palette',
      labelSiteTitle: 'Site Title',
      labelSiteDesc: 'Site Description',
      labelAccentColor: 'Accent Color (Hex)',
      accentPickerAria: 'Accent color picker',
      curatedPalettesLabel: 'Curated High-Contrast Palettes',
      paletteGroupAria: 'Curated color palettes',
      wcagWhiteLabel: 'White Text on Accent',
      wcagLightLabel: 'Accent Text on Light Surface',
      btnSaveBranding: 'Apply Branding to Ghost',
      btnSavingBranding: 'Syncing...',
      btnViewBlog: 'View Live Blog',
      brandingPreviewAria: 'Live blog header and card preview',
      previewHeading: 'Live Blog Header & Card Preview',
      previewKicker: 'FEATURED PUBLICATION',
      previewCta: 'Subscribe',
      previewLink: 'Read latest issue ->',
      previewTag: 'Editorial',
      previewCardTitle: 'Local-First Architecture Notes',
      previewCardExcerpt: 'Fast cold starts, portable local SQLite storage, and instant branding sync across every page.',
      feat3Heading: 'Content & Members Backup, Export & Incremental Importer',
      feat3Desc: 'Export clean portable snapshots (excluding secrets and password hashes) as JSON or Markdown, and validate or incrementally import without duplicating slugs or emails.',
      exportTitle: '1-Click Portable Export',
      exportDesc: 'Includes site branding, posts, pages, tags, and member directory. Owner password hashes, sessions, and API secrets are never exported.',
      btnExportJson: 'Download JSON Snapshot (.json)',
      btnExportMd: 'Download Markdown Archive (.md)',
      btnLoadSnapshot: 'Load Live Snapshot into Editor',
      importTitle: 'JSON Validator & Incremental Importer',
      labelBackupFile: 'Upload Backup JSON File',
      labelBackupJson: 'Backup JSON Payload (dopame-ghost-backup/v1)',
      phBackupJson: '{"schema":"dopame-ghost-backup/v1","tags":[],"pages":[],"posts":[],"members":[]}',
      btnValidateBackup: 'Validate & Dry-Run',
      btnImportBackup: 'Run Incremental Import',
      feat4Heading: 'Ghost & bun:sqlite Live Health & Storage Monitor',
      feat4Desc: 'Inspect live process metrics, dynamic port, PID, SQLite tables and migrations, local image disk usage, recent 50-line logs, and trigger a zero-data-loss graceful restart.',
      labelAutoRefresh: 'Auto-refresh (5s)',
      btnRefreshNow: 'Refresh Now',
      btnRestartGhost: 'Restart Ghost Gracefully',
      btnRestarting: 'Restarting...',
      metricsGridAria: 'Live runtime metrics',
      metricStatus: 'Runtime Status',
      metricProc: 'Process & Port',
      metricDb: 'SQLite Database',
      metricEntities: 'Content & Members',
      metricImages: 'Local Images Storage',
      metricBoot: 'Last Boot Time',
      logsTitle: 'Recent Ghost Runtime Logs (Last 50 Lines)',
      logViewerAria: 'Ghost runtime log output',
      footerCredit: 'Ghost 6.81 (MIT License) • Local-First Dopame OS Edition',
      footerStack: 'Powered by Bun + bun:sqlite + Sharp',
      statusReady: 'Ready',
      statusStarting: 'Starting',
      statusError: 'Error',
      setupDoneLabel: 'Owner setup complete',
      setupPendingLabel: 'Initial setup pending',
      wcagAaa: 'AAA Pass',
      wcagAa: 'AA Pass',
      wcagLow: 'Low Contrast',
      msgPublishOk: 'Published to Ghost successfully: ',
      linkViewPost: 'Open Live Post',
      linkOpenEditor: 'Open in Ghost Editor',
      msgBrandingOk: 'Site branding and accent color synced to Ghost.',
      msgBrandingLoaded: 'Loaded current site branding from Ghost.',
      msgExportJsonOk: 'JSON snapshot exported ({posts} posts, {pages} pages, {tags} tags, {members} members).',
      msgExportMdOk: 'Markdown archive generated and downloaded.',
      msgSnapshotLoaded: 'Live snapshot loaded into editor. Click Validate or Incremental Import to test.',
      msgJsonInvalid: 'Invalid JSON: please provide a well-formed JSON object.',
      msgDryRunOk: 'Validation passed (dry-run mode, no writes performed)',
      msgImportOk: 'Incremental import complete (existing slugs and emails skipped safely)',
      tblEntity: 'Entity',
      tblCreated: 'Created',
      tblSkipped: 'Skipped (Existing)',
      entTags: 'Tags',
      entPages: 'Pages',
      entPosts: 'Posts',
      entMembers: 'Members',
      msgRestartOk: 'Ghost restarted gracefully: PID {oldPid} -> PID {newPid} in {ms}ms with zero data loss.',
      pillPostsFmt: '{posts} posts • {pages} pages • {tags} tags • {members} members',
      pillDbFmt: 'SQLite: {tables} tables / {migrations} migrations',
      dbSchemaFmt: '{tables} tables • {migrations} migrations',
      entitiesDetailFmt: '{posts} posts / {pages} pages / {tags} tags / {members} members',
      imagesCountFmt: '{count} files',
      uptimeFmt: 'Port {port} • Up {uptime}',
      updatedAtFmt: 'Updated {time}',
    },
  };

  var TEMPLATES = [
    {
      id: 'postmortem',
      zh: {
        badge: '工程复盘',
        name: '技术故障复盘报告',
        desc: '包含影响范围、时间线、根因分析与可追踪改进项的工程复盘模板。',
        title: '生产环境 SQLite 并发写入延迟复盘与优化方案',
        tags: '工程复盘, 架构',
        body:
          '## 事件摘要\n\n本次复盘记录本地出版引擎在高并发图片上传与内容写入时的响应波动，以及通过 WAL 与锁超时优化后的恢复结果。\n\n## 时间线\n\n- **10:00** — 监控捕获平均响应时间从 18ms 上升至 140ms\n- **10:06** — 定位到连接池争用与未排序迁移扫描日志\n- **10:15** — 启用 `busy_timeout` 与异步流式写入，延迟恢复至 12ms\n\n## 根因与行动项\n\n- 为只读健康巡检与写路径分离 SQLite 句柄\n- 增加 5 秒级本地存储与进程健康观测面板\n- 在每次发布前运行全链路 E2E 零错误校验',
      },
      en: {
        badge: 'Postmortem',
        name: 'Engineering Incident Postmortem',
        desc: 'Structured incident timeline, root-cause breakdown, and actionable follow-ups.',
        title: 'Local SQLite Write Contention Postmortem and Remediation',
        tags: 'Engineering, Postmortem',
        body:
          '## Incident Summary\n\nThis postmortem reviews a brief latency spike during concurrent cover image uploads and content writes, along with the remediation applied.\n\n## Timeline\n\n- **10:00** — Health monitor detected median write latency climbing from 18ms to 140ms\n- **10:06** — Traced contention to shared connection locks during heavy batch imports\n- **10:15** — Separated read-only telemetry handles and set `busy_timeout`, restoring 12ms latency\n\n## Action Items\n\n- Isolate read-only monitoring queries from write operations\n- Keep automated 5-second health metrics visible in Publishing Studio\n- Run full end-to-end verification before every release',
      },
    },
    {
      id: 'release',
      zh: {
        badge: '产品发布',
        name: '产品版本发布说明',
        desc: '突出核心新特性、性能指标、升级指引与下一阶段路线图。',
        title: 'Ghost 本地优先出版工作台 v1.0 正式发布',
        tags: '产品发布, 更新日志',
        body:
          '## 核心亮点\n\n全新 **Ghost 出版工作台** 现已内置于本地 Ghost 实例中，助你无需外部依赖即可完成创作、品牌调色、备份迁移与运维监控。\n\n## 本次更新\n\n- 精选双语写作模板与本地 PNG 封面图一键生成\n- 站点品牌与 WCAG 对比度实时调色板工作室\n- 无敏感字段的 JSON / Markdown 导出与增量校验导入\n- `bun:sqlite` 实时监控与一键优雅重启\n\n> 所有数据均完整保存在本地数据目录中，离线可用、随时可迁移。',
      },
      en: {
        badge: 'Release Notes',
        name: 'Product Release Announcement',
        desc: 'Highlights key features, performance numbers, and upgrade guidance.',
        title: 'Ghost Local-First Publishing Studio v1.0 Release Notes',
        tags: 'Release, Changelog',
        body:
          '## Highlights\n\nThe new **Ghost Publishing Studio** ships directly alongside your local Ghost instance for zero-dependency publishing, branding, backups, and health monitoring.\n\n## What Is New\n\n- Curated bilingual editorial templates with local PNG cover generation\n- Live site branding and WCAG contrast palette studio\n- Secret-free JSON and Markdown backups with incremental validation\n- Live `bun:sqlite` telemetry and graceful one-click restart\n\n> Every post, image, and subscriber stays safely inside your local data directory.',
      },
    },
    {
      id: 'weekly',
      zh: {
        badge: '双语周刊',
        name: '双语技术与设计周刊',
        desc: '适合固定周期发行的深度导读、精选链接与思考笔记栏目。',
        title: '第 12 期周刊：本地优先软件与极速内容工作流',
        tags: '周刊, 本地优先',
        body:
          '## 本周卷首语\n\n当写作工具不再依赖远端云服务与漫长等待，创作者可以把注意力重新放回思想本身。\n\n## 本周精选\n\n- **极速启动**：使用 Bun 与原生 SQLite 在数秒内拉起完整内容管理系统\n- **无障碍语义化**：清晰的地标与标签让人类与系统智能体都能顺畅操作\n- **可移植归档**：同时拥有结构化 JSON 与人类可读的 Markdown 双格式备份\n\n## 下期预告\n\n下一期我们将分享如何通过自动化 Actions 将日常调研笔记一键沉淀为系列专栏。',
      },
      en: {
        badge: 'Weekly Digest',
        name: 'Bilingual Editorial Weekly',
        desc: 'Recurring digest format for curated essays, links, and field notes.',
        title: 'Issue 12 Weekly: Local-First Software and Fast Publishing',
        tags: 'Weekly, Local-First',
        body:
          '## Editor Note\n\nWhen publishing tools run instantaneously on your own machine with zero external bloat, creators can stay focused on writing.\n\n## Top Picks This Week\n\n- **Instant Startup**: Boot a full Ghost editorial engine on Bun and SQLite in seconds\n- **Accessible Semantics**: Clear landmarks and labels help both readers and system agents\n- **Portable Archives**: Maintain both structured JSON snapshots and readable Markdown exports\n\n## Coming Next\n\nNext week we explore automating weekly research summaries using structured app actions.',
      },
    },
    {
      id: 'booknotes',
      zh: {
        badge: '深度书评',
        name: '深度书评与读书笔记',
        desc: '提炼核心论点、精彩摘录与实践启发的长文笔记结构。',
        title: '《设计数据密集型应用》重读笔记：可靠性与可演进性',
        tags: '读书笔记, 系统设计',
        body:
          '## 核心命题\n\n优秀的软件系统不仅要在顺利时运行良好，更要在磁盘受限、进程重启或网络中断时依然守住数据一致性。\n\n## 关键摘录\n\n> 可维护性的本质是降低未来每一次变更的认知成本。\n\n## 实践启发\n\n- 任何导入导出流程都应默认幂等，避免重复执行污染状态\n- 将运行时状态观测放在一等位置，让问题在第一时间可见\n- 保持清晰的模块边界与自动化回归测试',
      },
      en: {
        badge: 'Book Notes',
        name: 'Deep Book Review & Notes',
        desc: 'Long-form review structure with thesis, pull quotes, and key takeaways.',
        title: 'Re-Reading Designing Data-Intensive Applications: Reliability Notes',
        tags: 'Books, Architecture',
        body:
          '## Core Thesis\n\nGreat software systems are judged not only by happy-path speed, but by how gracefully they protect data integrity across restarts and offline conditions.\n\n## Standout Quote\n\n> Maintainability is fundamentally about lowering the cognitive cost of every future change.\n\n## Practical Takeaways\n\n- Design every import and migration pipeline to be idempotent by default\n- Treat live health telemetry as a first-class editorial feature\n- Keep clean module boundaries backed by automated verification',
      },
    },
  ];

  var PALETTES = [
    { nameZh: '皇家钴蓝', nameEn: 'Cobalt Blue', hex: '#2563EB' },
    { nameZh: '深海青绿', nameEn: 'Deep Teal', hex: '#0F766E' },
    { nameZh: '曜石靛紫', nameEn: 'Indigo Ink', hex: '#4338CA' },
    { nameZh: '绯红印记', nameEn: 'Crimson Rose', hex: '#BE123C' },
    { nameZh: '琥珀古铜', nameEn: 'Warm Rust', hex: '#B45309' },
    { nameZh: '石墨纯黑', nameEn: 'Obsidian', hex: '#15171A' },
  ];

  var state = {
    lang: 'zh',
    activePanel: 'templates',
    selectedTemplateId: 'postmortem',
    autoRefreshTimer: null,
    lastHealth: null,
    lastBranding: null,
    userEditedComposer: false,
  };

  function resolveInitialLang() {
    var params = new URLSearchParams(window.location.search);
    var q = params.get('lang');
    if (q === 'en' || q === 'zh') {
      try {
        localStorage.setItem(STORAGE_KEY, q);
      } catch (_) {}
      return q;
    }
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'zh') return saved;
    } catch (_) {}
    return 'zh';
  }

  function t(key, vars) {
    var dict = I18N[state.lang] || I18N.zh;
    var text = dict[key] !== undefined ? dict[key] : key;
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        text = text.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return text;
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function formatUptime(ms) {
    var sec = Math.max(0, Math.floor((ms || 0) / 1000));
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    if (h > 0) return h + 'h ' + m + 'm';
    if (m > 0) return m + 'm ' + s + 's';
    return s + 's';
  }

  function hexToRgb(hex) {
    var clean = String(hex || '').replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 37, g: 99, b: 235 };
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }

  function relLuminance(rgb) {
    var conv = [rgb.r, rgb.g, rgb.b].map(function (v) {
      var s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * conv[0] + 0.7152 * conv[1] + 0.0722 * conv[2];
  }

  function contrastRatio(hexA, hexB) {
    var l1 = relLuminance(hexToRgb(hexA));
    var l2 = relLuminance(hexToRgb(hexB));
    var lighter = Math.max(l1, l2);
    var darker = Math.min(l1, l2);
    return (lighter + 0.05) / (darker + 0.05);
  }

  function applyI18n() {
    document.documentElement.lang = state.lang === 'en' ? 'en' : 'zh-CN';
    document.title = t('pageTitle');

    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var key = el.getAttribute('data-i18n');
      if (key) el.textContent = t(key);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
      var key = el.getAttribute('data-i18n-placeholder');
      if (key) el.setAttribute('placeholder', t(key));
    });
    document.querySelectorAll('[data-i18n-aria]').forEach(function (el) {
      var key = el.getAttribute('data-i18n-aria');
      if (key) el.setAttribute('aria-label', t(key));
    });

    var zhBtn = document.getElementById('lang-btn-zh');
    var enBtn = document.getElementById('lang-btn-en');
    if (zhBtn && enBtn) {
      zhBtn.textContent = t('langBtnZhText');
      enBtn.textContent = t('langBtnEnText');
      zhBtn.setAttribute('aria-label', t('langBtnZhAria'));
      enBtn.setAttribute('aria-label', t('langBtnEnAria'));
      zhBtn.setAttribute('aria-pressed', String(state.lang === 'zh'));
      enBtn.setAttribute('aria-pressed', String(state.lang === 'en'));
    }

    renderTemplateCards();
    if (!state.userEditedComposer) {
      selectTemplate(state.selectedTemplateId, false);
    }
    renderPalettes();
    updateBrandingPreview();
    if (state.lastHealth) {
      renderHealth(state.lastHealth);
    }
  }

  function setLanguage(lang) {
    if (lang !== 'zh' && lang !== 'en') return;
    state.lang = lang;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch (_) {}
    var url = new URL(window.location.href);
    url.searchParams.set('lang', lang);
    window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    applyI18n();
  }

  function switchPanel(panelName, updateHash) {
    var valid = ['templates', 'branding', 'backup', 'health'];
    if (valid.indexOf(panelName) === -1) panelName = 'templates';
    state.activePanel = panelName;

    valid.forEach(function (name) {
      var tab = document.getElementById('tab-' + name);
      var panel = document.getElementById('panel-' + name);
      var isActive = name === panelName;
      if (tab) {
        tab.classList.toggle('active', isActive);
        tab.setAttribute('aria-selected', String(isActive));
        tab.setAttribute('tabindex', isActive ? '0' : '-1');
      }
      if (panel) {
        panel.classList.toggle('hidden', !isActive);
      }
    });

    if (updateHash !== false) {
      window.history.replaceState({}, '', window.location.pathname + window.location.search + '#' + panelName);
    }
  }

  function renderTemplateCards() {
    var container = document.getElementById('template-cards');
    if (!container) return;
    container.innerHTML = '';

    TEMPLATES.forEach(function (tpl) {
      var copy = tpl[state.lang] || tpl.en;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'template-card' + (tpl.id === state.selectedTemplateId ? ' selected' : '');
      btn.setAttribute('role', 'listitem');
      btn.setAttribute('data-template-id', tpl.id);
      btn.setAttribute('aria-pressed', String(tpl.id === state.selectedTemplateId));

      var tagSpan = document.createElement('span');
      tagSpan.className = 'template-tag';
      tagSpan.textContent = copy.badge;

      var titleSpan = document.createElement('span');
      titleSpan.className = 'template-card-title';
      titleSpan.textContent = copy.name;

      var descSpan = document.createElement('span');
      descSpan.className = 'template-card-desc';
      descSpan.textContent = copy.desc;

      btn.appendChild(tagSpan);
      btn.appendChild(titleSpan);
      btn.appendChild(descSpan);

      btn.addEventListener('click', function () {
        selectTemplate(tpl.id, true);
      });

      container.appendChild(btn);
    });
  }

  function selectTemplate(id, userTriggered) {
    var tpl = TEMPLATES.find(function (item) {
      return item.id === id;
    }) || TEMPLATES[0];
    state.selectedTemplateId = tpl.id;
    if (userTriggered) {
      state.userEditedComposer = false;
    }

    var copy = tpl[state.lang] || tpl.en;
    var titleEl = document.getElementById('post-title');
    var tagsEl = document.getElementById('post-tags');
    var contentEl = document.getElementById('post-content');
    if (titleEl) titleEl.value = copy.title;
    if (tagsEl) tagsEl.value = copy.tags;
    if (contentEl) contentEl.value = copy.body;

    document.querySelectorAll('.template-card').forEach(function (el) {
      var isSel = el.getAttribute('data-template-id') === tpl.id;
      el.classList.toggle('selected', isSel);
      el.setAttribute('aria-pressed', String(isSel));
    });
  }

  function showResult(elId, isOk, htmlContent) {
    var el = document.getElementById(elId);
    if (!el) return;
    el.classList.remove('hidden', 'result-ok', 'result-err');
    el.classList.add(isOk ? 'result-ok' : 'result-err');
    el.innerHTML = htmlContent;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function apiJson(url, options) {
    var res = await fetch(url, options || {});
    var data = null;
    try {
      data = await res.json();
    } catch (_) {
      data = null;
    }
    if (!res.ok) {
      var msg =
        (data && data.error && data.error.message) ||
        (data && data.message) ||
        'Request failed (HTTP ' + res.status + ')';
      var err = new Error(msg);
      err.code = data && data.error && data.error.code;
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function handlePublishSubmit(ev) {
    ev.preventDefault();
    var btn = document.getElementById('btn-publish-post');
    var title = (document.getElementById('post-title').value || '').trim();
    var tagsRaw = (document.getElementById('post-tags').value || '').trim();
    var content = (document.getElementById('post-content').value || '').trim();
    var status = document.getElementById('post-status').value || 'published';
    var generateImage = Boolean(document.getElementById('post-gen-image').checked);

    btn.disabled = true;
    btn.textContent = t('btnPublishing');

    try {
      var res = await apiJson('/api/dopame/studio/publish', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title: title,
          content: content,
          tag: tagsRaw,
          status: status,
          generateImage: generateImage,
        }),
      });
      var post = res.post || res;
      showResult(
        'publish-result',
        true,
        '<div><strong>' +
          escapeHtml(t('msgPublishOk')) +
          '</strong> ' +
          escapeHtml(post.title) +
          ' (<code>' +
          escapeHtml(post.slug) +
          '</code>)</div>' +
          '<div class="result-links">' +
          '<a href="' +
          escapeHtml(post.url) +
          '">' +
          escapeHtml(t('linkViewPost')) +
          '</a>' +
          '<a href="' +
          escapeHtml(post.editorUrl) +
          '">' +
          escapeHtml(t('linkOpenEditor')) +
          '</a>' +
          '</div>',
      );
      void refreshHealth();
    } catch (err) {
      showResult('publish-result', false, escapeHtml(err.message || String(err)));
    } finally {
      btn.disabled = false;
      btn.textContent = t('btnPublishPost');
    }
  }

  function renderPalettes() {
    var wrap = document.getElementById('palette-swatches');
    if (!wrap) return;
    var currentHex = (document.getElementById('brand-color-hex').value || '#2563EB').toUpperCase();
    wrap.innerHTML = '';

    PALETTES.forEach(function (pal) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-btn' + (pal.hex.toUpperCase() === currentHex ? ' active' : '');
      btn.setAttribute('data-hex', pal.hex);
      var label = state.lang === 'en' ? pal.nameEn : pal.nameZh;
      btn.setAttribute('aria-label', label + ' ' + pal.hex);

      var dot = document.createElement('span');
      dot.className = 'swatch-dot';
      dot.style.background = pal.hex;

      var txt = document.createElement('span');
      txt.textContent = label;

      btn.appendChild(dot);
      btn.appendChild(txt);
      btn.addEventListener('click', function () {
        document.getElementById('brand-color-hex').value = pal.hex;
        document.getElementById('brand-color-picker').value = pal.hex;
        renderPalettes();
        updateBrandingPreview();
      });
      wrap.appendChild(btn);
    });
  }

  function updateBrandingPreview() {
    var titleEl = document.getElementById('brand-title');
    var descEl = document.getElementById('brand-desc');
    var hexEl = document.getElementById('brand-color-hex');
    var pickerEl = document.getElementById('brand-color-picker');
    if (!titleEl || !descEl || !hexEl) return;

    var title = titleEl.value.trim() || 'Ghost Publication';
    var desc = descEl.value.trim() || 'Local-first independent publication.';
    var rawHex = hexEl.value.trim();
    var validHex = /^#[0-9a-fA-F]{6}$/.test(rawHex) ? rawHex.toUpperCase() : '#2563EB';
    if (/^#[0-9a-fA-F]{6}$/.test(rawHex) && pickerEl) {
      pickerEl.value = validHex;
    }

    var pTitle = document.getElementById('preview-title');
    var pDesc = document.getElementById('preview-desc');
    var pCta = document.getElementById('preview-cta');
    var pLink = document.getElementById('preview-link');
    var pKicker = document.getElementById('preview-kicker');
    var pTag = document.getElementById('preview-tag');
    var pHero = document.getElementById('preview-hero');

    if (pTitle) pTitle.textContent = title;
    if (pDesc) pDesc.textContent = desc;
    if (pCta) pCta.style.background = validHex;
    if (pLink) pLink.style.color = validHex;
    if (pKicker) pKicker.style.color = validHex;
    if (pTag) pTag.style.color = validHex;
    if (pHero) {
      var rgb = hexToRgb(validHex);
      pHero.style.background =
        'linear-gradient(180deg, rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.11) 0%, #ffffff 100%)';
    }

    var onWhite = contrastRatio(validHex, '#FFFFFF');
    var onLight = contrastRatio(validHex, '#F8FAFC');

    var wRatioEl = document.getElementById('wcag-white-ratio');
    var wBadgeEl = document.getElementById('wcag-white-badge');
    var lRatioEl = document.getElementById('wcag-light-ratio');
    var lBadgeEl = document.getElementById('wcag-light-badge');

    function setBadge(ratioEl, badgeEl, ratio) {
      if (!ratioEl || !badgeEl) return;
      ratioEl.textContent = ratio.toFixed(2) + ':1';
      badgeEl.classList.remove('badge-pass', 'badge-warn');
      if (ratio >= 7) {
        badgeEl.textContent = t('wcagAaa');
        badgeEl.classList.add('badge-pass');
      } else if (ratio >= 4.5) {
        badgeEl.textContent = t('wcagAa');
        badgeEl.classList.add('badge-pass');
      } else {
        badgeEl.textContent = t('wcagLow');
        badgeEl.classList.add('badge-warn');
      }
    }

    setBadge(wRatioEl, wBadgeEl, onWhite);
    setBadge(lRatioEl, lBadgeEl, onLight);
  }

  async function loadBranding(showToast) {
    try {
      var data = await apiJson('/api/dopame/studio/branding');
      state.lastBranding = data;
      document.getElementById('brand-title').value = data.title || 'Ghost';
      document.getElementById('brand-desc').value = data.description || '';
      var hex = /^#[0-9a-fA-F]{6}$/.test(data.accentColor || '')
        ? data.accentColor.toUpperCase()
        : '#2563EB';
      document.getElementById('brand-color-hex').value = hex;
      document.getElementById('brand-color-picker').value = hex;
      var pUrl = document.getElementById('preview-url');
      if (pUrl) pUrl.textContent = (data.url || window.location.origin) + '/';
      renderPalettes();
      updateBrandingPreview();
      if (showToast) {
        showResult('branding-result', true, escapeHtml(t('msgBrandingLoaded')));
      }
    } catch (err) {
      if (showToast) {
        showResult('branding-result', false, escapeHtml(err.message || String(err)));
      }
    }
  }

  async function handleBrandingSubmit(ev) {
    ev.preventDefault();
    var btn = document.getElementById('btn-save-branding');
    btn.disabled = true;
    btn.textContent = t('btnSavingBranding');
    try {
      var updated = await apiJson('/api/dopame/studio/branding', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title: document.getElementById('brand-title').value.trim(),
          description: document.getElementById('brand-desc').value.trim(),
          accentColor: document.getElementById('brand-color-hex').value.trim(),
        }),
      });
      state.lastBranding = updated;
      updateBrandingPreview();
      showResult('branding-result', true, escapeHtml(t('msgBrandingOk')));
    } catch (err) {
      showResult('branding-result', false, escapeHtml(err.message || String(err)));
    } finally {
      btn.disabled = false;
      btn.textContent = t('btnSaveBranding');
    }
  }

  function triggerDownload(filename, content, mime) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  async function handleExportJson(loadIntoEditorOnly) {
    try {
      var snap = await apiJson('/api/dopame/studio/backup');
      var pretty = JSON.stringify(snap, null, 2);
      if (loadIntoEditorOnly) {
        document.getElementById('backup-json-input').value = pretty;
        showResult('export-result', true, escapeHtml(t('msgSnapshotLoaded')));
      } else {
        triggerDownload(
          'ghost-backup-' + new Date().toISOString().slice(0, 10) + '.json',
          pretty,
          'application/json',
        );
        showResult(
          'export-result',
          true,
          escapeHtml(
            t('msgExportJsonOk', {
              posts: (snap.posts || []).length,
              pages: (snap.pages || []).length,
              tags: (snap.tags || []).length,
              members: (snap.members || []).length,
            }),
          ),
        );
      }
    } catch (err) {
      showResult('export-result', false, escapeHtml(err.message || String(err)));
    }
  }

  async function handleExportMarkdown() {
    try {
      var res = await fetch('/api/dopame/studio/backup.md');
      if (!res.ok) {
        var errJson = await res.json().catch(function () { return null; });
        throw new Error((errJson && errJson.error && errJson.error.message) || 'Export failed');
      }
      var md = await res.text();
      triggerDownload(
        'ghost-archive-' + new Date().toISOString().slice(0, 10) + '.md',
        md,
        'text/markdown; charset=utf-8',
      );
      showResult('export-result', true, escapeHtml(t('msgExportMdOk')));
    } catch (err) {
      showResult('export-result', false, escapeHtml(err.message || String(err)));
    }
  }

  async function handleBackupImport(dryRun) {
    var raw = (document.getElementById('backup-json-input').value || '').trim();
    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (_) {
      showResult('import-result', false, escapeHtml(t('msgJsonInvalid')));
      return;
    }

    try {
      var res = await apiJson('/api/dopame/studio/import' + (dryRun ? '?dryRun=1' : ''), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      var heading = dryRun ? t('msgDryRunOk') : t('msgImportOk');
      var tableHtml =
        '<div><strong>' +
        escapeHtml(heading) +
        '</strong></div>' +
        '<table class="summary-table">' +
        '<thead><tr><th>' +
        escapeHtml(t('tblEntity')) +
        '</th><th>' +
        escapeHtml(t('tblCreated')) +
        '</th><th>' +
        escapeHtml(t('tblSkipped')) +
        '</th></tr></thead><tbody>' +
        '<tr><td>' + escapeHtml(t('entTags')) + '</td><td>' + res.created.tags + '</td><td>' + res.skipped.tags + '</td></tr>' +
        '<tr><td>' + escapeHtml(t('entPages')) + '</td><td>' + res.created.pages + '</td><td>' + res.skipped.pages + '</td></tr>' +
        '<tr><td>' + escapeHtml(t('entPosts')) + '</td><td>' + res.created.posts + '</td><td>' + res.skipped.posts + '</td></tr>' +
        '<tr><td>' + escapeHtml(t('entMembers')) + '</td><td>' + res.created.members + '</td><td>' + res.skipped.members + '</td></tr>' +
        '</tbody></table>';
      showResult('import-result', true, tableHtml);
      if (!dryRun) {
        void refreshHealth();
      }
    } catch (err) {
      showResult('import-result', false, escapeHtml(err.message || String(err)));
    }
  }

  function renderHealth(h) {
    state.lastHealth = h;
    var statusText =
      h.status === 'ready'
        ? t('statusReady')
        : h.status === 'error'
          ? t('statusError')
          : t('statusStarting');

    var pillStatus = document.getElementById('pill-status-text');
    var pillPid = document.getElementById('pill-pid');
    var pillDb = document.getElementById('pill-db');
    var pillCounts = document.getElementById('pill-counts');
    var setupBanner = document.getElementById('setup-banner');

    if (pillStatus) pillStatus.textContent = statusText;
    if (pillPid) pillPid.textContent = 'PID: ' + (h.pid || '—') + ' (:' + (h.port || '—') + ')';
    if (pillDb) {
      pillDb.textContent = t('pillDbFmt', {
        tables: h.sqlite ? h.sqlite.tables : 0,
        migrations: h.sqlite ? h.sqlite.migrations : 0,
      });
    }
    if (pillCounts && h.counts) {
      pillCounts.textContent = t('pillPostsFmt', h.counts);
    }
    if (setupBanner) {
      setupBanner.classList.toggle('hidden', Boolean(h.setupComplete));
    }

    var setText = function (id, val) {
      var el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    setText('m-status', statusText);
    setText('m-setup', h.setupComplete ? t('setupDoneLabel') : t('setupPendingLabel'));
    setText('m-pid', 'PID ' + (h.pid || '—'));
    setText('m-uptime', t('uptimeFmt', { port: h.port || '—', uptime: formatUptime(h.uptimeMs) }));
    setText('m-db-size', formatBytes(h.sqlite ? h.sqlite.bytes : 0));
    setText(
      'm-db-schema',
      t('dbSchemaFmt', {
        tables: h.sqlite ? h.sqlite.tables : 0,
        migrations: h.sqlite ? h.sqlite.migrations : 0,
      }),
    );

    var c = h.counts || { posts: 0, pages: 0, tags: 0, members: 0 };
    setText('m-entities', String(c.posts + c.pages + c.tags + c.members));
    setText('m-entities-detail', t('entitiesDetailFmt', c));

    setText('m-images-count', t('imagesCountFmt', { count: h.images ? h.images.count : 0 }));
    setText('m-images-size', formatBytes(h.images ? h.images.totalBytes : 0));
    setText('m-boot', h.bootMs !== null && h.bootMs !== undefined ? h.bootMs + ' ms' : '—');
    setText('m-data-dir', h.dataDir || '—');

    var logsEl = document.getElementById('health-logs');
    if (logsEl) {
      logsEl.textContent = (h.logs || []).join('\n') || '(no logs yet)';
    }
    setText('logs-updated-at', t('updatedAtFmt', { time: new Date().toLocaleTimeString() }));
  }

  async function refreshHealth() {
    try {
      var h = await apiJson('/api/dopame/health');
      renderHealth(h);
    } catch (_) {
      // ignore transient poll errors during restart
    }
  }

  async function handleRestartGhost() {
    var btn = document.getElementById('btn-restart-ghost');
    btn.disabled = true;
    btn.textContent = t('btnRestarting');
    try {
      var res = await apiJson('/api/dopame/restart', { method: 'POST' });
      if (res.health) {
        renderHealth(res.health);
      }
      showResult(
        'restart-result',
        true,
        escapeHtml(
          t('msgRestartOk', {
            oldPid: res.previousPid || '—',
            newPid: res.newPid || '—',
            ms: res.restartMs || 0,
          }),
        ),
      );
    } catch (err) {
      showResult('restart-result', false, escapeHtml(err.message || String(err)));
    } finally {
      btn.disabled = false;
      btn.textContent = t('btnRestartGhost');
    }
  }

  function setupAutoRefresh() {
    if (state.autoRefreshTimer) {
      clearInterval(state.autoRefreshTimer);
      state.autoRefreshTimer = null;
    }
    var cb = document.getElementById('health-autorefresh');
    if (cb && cb.checked) {
      state.autoRefreshTimer = setInterval(function () {
        void refreshHealth();
      }, 5000);
    }
  }

  function init() {
    state.lang = resolveInitialLang();
    applyI18n();

    var hashPanel = (window.location.hash || '').replace('#', '');
    if (hashPanel) {
      switchPanel(hashPanel, false);
    }

    window.addEventListener('hashchange', function () {
      var nextPanel = (window.location.hash || '').replace('#', '');
      if (nextPanel) {
        switchPanel(nextPanel, false);
      }
    });

    document.getElementById('lang-btn-zh').addEventListener('click', function () {
      setLanguage('zh');
    });
    document.getElementById('lang-btn-en').addEventListener('click', function () {
      setLanguage('en');
    });

    var tabBtns = Array.prototype.slice.call(document.querySelectorAll('.tab-btn'));
    tabBtns.forEach(function (btn, idx) {
      btn.addEventListener('click', function () {
        switchPanel(btn.getAttribute('data-panel'), true);
      });
      btn.addEventListener('keydown', function (ev) {
        if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
          ev.preventDefault();
          var nextIdx = ev.key === 'ArrowRight' ? (idx + 1) % tabBtns.length : (idx - 1 + tabBtns.length) % tabBtns.length;
          tabBtns[nextIdx].focus();
          switchPanel(tabBtns[nextIdx].getAttribute('data-panel'), true);
        }
      });
    });

    ['post-title', 'post-tags', 'post-content'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', function () {
          state.userEditedComposer = true;
        });
      }
    });

    document.getElementById('publish-form').addEventListener('submit', handlePublishSubmit);

    document.getElementById('branding-form').addEventListener('submit', handleBrandingSubmit);
    document.getElementById('btn-reload-branding').addEventListener('click', function () {
      void loadBranding(true);
    });
    ['brand-title', 'brand-desc', 'brand-color-hex'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', function () {
        renderPalettes();
        updateBrandingPreview();
      });
    });
    document.getElementById('brand-color-picker').addEventListener('input', function (ev) {
      document.getElementById('brand-color-hex').value = ev.target.value.toUpperCase();
      renderPalettes();
      updateBrandingPreview();
    });

    document.getElementById('btn-export-json').addEventListener('click', function () {
      void handleExportJson(false);
    });
    document.getElementById('btn-export-md').addEventListener('click', function () {
      void handleExportMarkdown();
    });
    document.getElementById('btn-preview-backup').addEventListener('click', function () {
      void handleExportJson(true);
    });
    document.getElementById('backup-file').addEventListener('change', function (ev) {
      var file = ev.target.files && ev.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        document.getElementById('backup-json-input').value = String(reader.result || '');
      };
      reader.readAsText(file);
    });
    document.getElementById('btn-validate-backup').addEventListener('click', function () {
      void handleBackupImport(true);
    });
    document.getElementById('btn-import-backup').addEventListener('click', function () {
      void handleBackupImport(false);
    });

    document.getElementById('btn-refresh-health').addEventListener('click', function () {
      void refreshHealth();
    });
    document.getElementById('btn-restart-ghost').addEventListener('click', function () {
      void handleRestartGhost();
    });
    document.getElementById('health-autorefresh').addEventListener('change', setupAutoRefresh);

    void refreshHealth();
    void loadBranding(false);
    setupAutoRefresh();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
