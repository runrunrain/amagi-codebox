export namespace aiproxy {
	
	export class Node {
	    id: string;
	    name: string;
	    type: string;
	
	    static createFrom(source: any = {}) {
	        return new Node(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.type = source["type"];
	    }
	}
	export class Group {
	    id: string;
	    name: string;
	    source: string;
	    nodes: Node[];
	    warnings: string[];
	    refreshable: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Group(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.source = source["source"];
	        this.nodes = this.convertValues(source["nodes"], Node);
	        this.warnings = source["warnings"];
	        this.refreshable = source["refreshable"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class Provider {
	    id: string;
	    name: string;
	    domains: string[];
	    formats: string[];
	    warnings: string[];
	
	    static createFrom(source: any = {}) {
	        return new Provider(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.domains = source["domains"];
	        this.formats = source["formats"];
	        this.warnings = source["warnings"];
	    }
	}
	export class Settings {
	    routing: router.Settings;
	    corePath: string;
	    v2raynDatabase: string;
	
	    static createFrom(source: any = {}) {
	        return new Settings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.routing = this.convertValues(source["routing"], router.Settings);
	        this.corePath = source["corePath"];
	        this.v2raynDatabase = source["v2raynDatabase"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SourceStatus {
	    available: boolean;
	    database: string;
	    groups: number;
	    nodes: number;
	    skipped: number;
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new SourceStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.available = source["available"];
	        this.database = source["database"];
	        this.groups = source["groups"];
	        this.nodes = source["nodes"];
	        this.skipped = source["skipped"];
	        this.error = source["error"];
	    }
	}
	export class State {
	    providers: Provider[];
	    interfaces: router.Interface[];
	    issues: string[];
	    enabled: boolean;
	    pending: boolean;
	    settings: Settings;
	    groups: Group[];
	    status: router.Status;
	    source: SourceStatus;
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new State(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.providers = this.convertValues(source["providers"], Provider);
	        this.interfaces = this.convertValues(source["interfaces"], router.Interface);
	        this.issues = source["issues"];
	        this.enabled = source["enabled"];
	        this.pending = source["pending"];
	        this.settings = this.convertValues(source["settings"], Settings);
	        this.groups = this.convertValues(source["groups"], Group);
	        this.status = this.convertValues(source["status"], router.Status);
	        this.source = this.convertValues(source["source"], SourceStatus);
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace benchmark {

	export class Plan {
	    replay: string;
	    id: string;
	    mode: string;
	    revision: string;
	    tasks: string[];
	    attempts: number;
	    parallel: number;
	    preset: string;
	    source: string;
	    commit: string;

	    static createFrom(source: any = {}) {
	        return new Plan(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.replay = source["replay"];
	        this.id = source["id"];
	        this.mode = source["mode"];
	        this.revision = source["revision"];
	        this.tasks = source["tasks"];
	        this.attempts = source["attempts"];
	        this.parallel = source["parallel"];
	        this.preset = source["preset"];
	        this.source = source["source"];
	        this.commit = source["commit"];
	    }
	}

}

export namespace claudeaccounts {
	
	export class ClaudeAccountRotationConfig {
	    schema_version: number;
	    enabled: boolean;
	    strategy: string;
	    threshold_percent: number;
	    cooldown_seconds: number;
	    hysteresis_points: number;
	    manual_respect_seconds: number;
	    acknowledged_risk_version?: string;
	
	    static createFrom(source: any = {}) {
	        return new ClaudeAccountRotationConfig(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.schema_version = source["schema_version"];
	        this.enabled = source["enabled"];
	        this.strategy = source["strategy"];
	        this.threshold_percent = source["threshold_percent"];
	        this.cooldown_seconds = source["cooldown_seconds"];
	        this.hysteresis_points = source["hysteresis_points"];
	        this.manual_respect_seconds = source["manual_respect_seconds"];
	        this.acknowledged_risk_version = source["acknowledged_risk_version"];
	    }
	}

}

export namespace codexplugin {
	
	export class AddMarketplaceRequest {
	    source: string;
	
	    static createFrom(source: any = {}) {
	        return new AddMarketplaceRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.source = source["source"];
	    }
	}
	export class AgentInfo {
	    name: string;
	    description: string;
	    filePath: string;
	
	    static createFrom(source: any = {}) {
	        return new AgentInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.description = source["description"];
	        this.filePath = source["filePath"];
	    }
	}
	export class CodexAvailablePlugin {
	    pluginId: string;
	    name: string;
	    marketplaceName: string;
	    version?: string;
	    description?: string;
	    author?: string;
	    repository?: string;
	    snapshotPath?: string;
	    manifestPath?: string;
	
	    static createFrom(source: any = {}) {
	        return new CodexAvailablePlugin(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.pluginId = source["pluginId"];
	        this.name = source["name"];
	        this.marketplaceName = source["marketplaceName"];
	        this.version = source["version"];
	        this.description = source["description"];
	        this.author = source["author"];
	        this.repository = source["repository"];
	        this.snapshotPath = source["snapshotPath"];
	        this.manifestPath = source["manifestPath"];
	    }
	}
	export class CodexMarketplace {
	    name: string;
	    source?: string;
	    repo?: string;
	    url?: string;
	    installLocation?: string;
	    snapshotPath?: string;
	    lastUpdated?: string;
	    rawLine?: string;
	
	    static createFrom(source: any = {}) {
	        return new CodexMarketplace(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.source = source["source"];
	        this.repo = source["repo"];
	        this.url = source["url"];
	        this.installLocation = source["installLocation"];
	        this.snapshotPath = source["snapshotPath"];
	        this.lastUpdated = source["lastUpdated"];
	        this.rawLine = source["rawLine"];
	    }
	}
	export class CodexPlugin {
	    id: string;
	    name: string;
	    marketplace: string;
	    version?: string;
	    enabled: boolean;
	    installPath?: string;
	    manifestPath?: string;
	    installedAt?: string;
	    lastUpdated?: string;
	    source?: string;
	    warning?: string;
	    duplicateOf?: string;
	
	    static createFrom(source: any = {}) {
	        return new CodexPlugin(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.marketplace = source["marketplace"];
	        this.version = source["version"];
	        this.enabled = source["enabled"];
	        this.installPath = source["installPath"];
	        this.manifestPath = source["manifestPath"];
	        this.installedAt = source["installedAt"];
	        this.lastUpdated = source["lastUpdated"];
	        this.source = source["source"];
	        this.warning = source["warning"];
	        this.duplicateOf = source["duplicateOf"];
	    }
	}
	export class HookInfo {
	    name: string;
	    event: string;
	    type: string;
	    command?: string;
	    filePath: string;
	
	    static createFrom(source: any = {}) {
	        return new HookInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.event = source["event"];
	        this.type = source["type"];
	        this.command = source["command"];
	        this.filePath = source["filePath"];
	    }
	}
	export class CommandInfo {
	    name: string;
	    description: string;
	    filePath: string;
	
	    static createFrom(source: any = {}) {
	        return new CommandInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.description = source["description"];
	        this.filePath = source["filePath"];
	    }
	}
	export class SkillInfo {
	    name: string;
	    description: string;
	    filePath: string;
	
	    static createFrom(source: any = {}) {
	        return new SkillInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.description = source["description"];
	        this.filePath = source["filePath"];
	    }
	}
	export class CodexPluginInterface {
	    displayName?: string;
	    shortDescription?: string;
	    longDescription?: string;
	    developerName?: string;
	    category?: string;
	    capabilities?: string[];
	    websiteURL?: string;
	    defaultPrompt?: string[];
	
	    static createFrom(source: any = {}) {
	        return new CodexPluginInterface(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.displayName = source["displayName"];
	        this.shortDescription = source["shortDescription"];
	        this.longDescription = source["longDescription"];
	        this.developerName = source["developerName"];
	        this.category = source["category"];
	        this.capabilities = source["capabilities"];
	        this.websiteURL = source["websiteURL"];
	        this.defaultPrompt = source["defaultPrompt"];
	    }
	}
	export class CodexPluginManifest {
	    name: string;
	    version: string;
	    description: string;
	    author?: Record<string, string>;
	    license?: string;
	    keywords?: string[];
	    homepage?: string;
	    repository?: string;
	    interface?: CodexPluginInterface;
	
	    static createFrom(source: any = {}) {
	        return new CodexPluginManifest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.version = source["version"];
	        this.description = source["description"];
	        this.author = source["author"];
	        this.license = source["license"];
	        this.keywords = source["keywords"];
	        this.homepage = source["homepage"];
	        this.repository = source["repository"];
	        this.interface = this.convertValues(source["interface"], CodexPluginInterface);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class CodexPluginDetail {
	    id: string;
	    name: string;
	    marketplace: string;
	    version?: string;
	    enabled: boolean;
	    installPath?: string;
	    manifestPath?: string;
	    installedAt?: string;
	    lastUpdated?: string;
	    source?: string;
	    warning?: string;
	    duplicateOf?: string;
	    manifest: CodexPluginManifest;
	    displayName?: string;
	    shortDescription?: string;
	    longDescription?: string;
	    skills: SkillInfo[];
	    agents: AgentInfo[];
	    commands: CommandInfo[];
	    hooks: HookInfo[];
	    hasMcp: boolean;
	    mcpServers?: Record<string, any>;
	    pluginType: string;
	
	    static createFrom(source: any = {}) {
	        return new CodexPluginDetail(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.marketplace = source["marketplace"];
	        this.version = source["version"];
	        this.enabled = source["enabled"];
	        this.installPath = source["installPath"];
	        this.manifestPath = source["manifestPath"];
	        this.installedAt = source["installedAt"];
	        this.lastUpdated = source["lastUpdated"];
	        this.source = source["source"];
	        this.warning = source["warning"];
	        this.duplicateOf = source["duplicateOf"];
	        this.manifest = this.convertValues(source["manifest"], CodexPluginManifest);
	        this.displayName = source["displayName"];
	        this.shortDescription = source["shortDescription"];
	        this.longDescription = source["longDescription"];
	        this.skills = this.convertValues(source["skills"], SkillInfo);
	        this.agents = this.convertValues(source["agents"], AgentInfo);
	        this.commands = this.convertValues(source["commands"], CommandInfo);
	        this.hooks = this.convertValues(source["hooks"], HookInfo);
	        this.hasMcp = source["hasMcp"];
	        this.mcpServers = source["mcpServers"];
	        this.pluginType = source["pluginType"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	export class CodexPluginsData {
	    marketplaces: CodexMarketplace[];
	    installed: CodexPlugin[];
	    available: CodexAvailablePlugin[];
	    warnings?: string[];
	
	    static createFrom(source: any = {}) {
	        return new CodexPluginsData(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.marketplaces = this.convertValues(source["marketplaces"], CodexMarketplace);
	        this.installed = this.convertValues(source["installed"], CodexPlugin);
	        this.available = this.convertValues(source["available"], CodexAvailablePlugin);
	        this.warnings = source["warnings"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class CommandResult {
	    success: boolean;
	    output: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new CommandResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.success = source["success"];
	        this.output = source["output"];
	        this.error = source["error"];
	    }
	}
	
	export class PluginSelector {
	    pluginId: string;
	    id?: string;
	    name?: string;
	    marketplace?: string;
	
	    static createFrom(source: any = {}) {
	        return new PluginSelector(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.pluginId = source["pluginId"];
	        this.id = source["id"];
	        this.name = source["name"];
	        this.marketplace = source["marketplace"];
	    }
	}

}

export namespace config {
	
	export class AgentTeamsConfig {
	    enabled: boolean;
	    teammate_mode: string;
	
	    static createFrom(source: any = {}) {
	        return new AgentTeamsConfig(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.enabled = source["enabled"];
	        this.teammate_mode = source["teammate_mode"];
	    }
	}
	export class AnthropicFormat {
	    enabled: boolean;
	    api_key?: string;
	    base_url?: string;
	    auth_key?: string;
	    headers?: Record<string, string>;
	    auth_header?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new AnthropicFormat(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.enabled = source["enabled"];
	        this.api_key = source["api_key"];
	        this.base_url = source["base_url"];
	        this.auth_key = source["auth_key"];
	        this.headers = source["headers"];
	        this.auth_header = source["auth_header"];
	    }
	}
	export class QuotaBalance {
	    currency: string;
	    total: number;
	    granted?: number;
	    topped_up?: number;
	    used?: number;
	    remaining?: number;
	
	    static createFrom(source: any = {}) {
	        return new QuotaBalance(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.currency = source["currency"];
	        this.total = source["total"];
	        this.granted = source["granted"];
	        this.topped_up = source["topped_up"];
	        this.used = source["used"];
	        this.remaining = source["remaining"];
	    }
	}
	export class QuotaWindow {
	    kind: string;
	    used_percent: number;
	    remaining?: number;
	    window_minutes?: number;
	    resets_at?: number;
	    label?: string;
	
	    static createFrom(source: any = {}) {
	        return new QuotaWindow(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kind = source["kind"];
	        this.used_percent = source["used_percent"];
	        this.remaining = source["remaining"];
	        this.window_minutes = source["window_minutes"];
	        this.resets_at = source["resets_at"];
	        this.label = source["label"];
	    }
	}
	export class ProviderQuotaEntry {
	    provider: string;
	    family: string;
	    status: string;
	    message?: string;
	    level?: string;
	    windows?: QuotaWindow[];
	    balance?: QuotaBalance;
	    source: string;
	    probed_at: string;
	
	    static createFrom(source: any = {}) {
	        return new ProviderQuotaEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.provider = source["provider"];
	        this.family = source["family"];
	        this.status = source["status"];
	        this.message = source["message"];
	        this.level = source["level"];
	        this.windows = this.convertValues(source["windows"], QuotaWindow);
	        this.balance = this.convertValues(source["balance"], QuotaBalance);
	        this.source = source["source"];
	        this.probed_at = source["probed_at"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ModalityProbeEntry {
	    vision?: boolean;
	    video?: boolean;
	    source: string;
	    probed_at: string;
	
	    static createFrom(source: any = {}) {
	        return new ModalityProbeEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.vision = source["vision"];
	        this.video = source["video"];
	        this.source = source["source"];
	        this.probed_at = source["probed_at"];
	    }
	}
	export class OpenCodePresetSource {
	    kind?: string;
	    legacy_provider?: string;
	    legacy_preset_key?: string;
	
	    static createFrom(source: any = {}) {
	        return new OpenCodePresetSource(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kind = source["kind"];
	        this.legacy_provider = source["legacy_provider"];
	        this.legacy_preset_key = source["legacy_preset_key"];
	    }
	}
	export class OpenCodeBinding {
	    local_provider: string;
	    format?: string;
	    inject?: string[];
	    env_fallback?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new OpenCodeBinding(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.local_provider = source["local_provider"];
	        this.format = source["format"];
	        this.inject = source["inject"];
	        this.env_fallback = source["env_fallback"];
	    }
	}
	export class OpenCodePreset {
	    id: string;
	    name: string;
	    description?: string;
	    config: number[];
	    bindings?: Record<string, OpenCodeBinding>;
	    source?: OpenCodePresetSource;
	
	    static createFrom(source: any = {}) {
	        return new OpenCodePreset(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.description = source["description"];
	        this.config = source["config"];
	        this.bindings = this.convertValues(source["bindings"], OpenCodeBinding, true);
	        this.source = this.convertValues(source["source"], OpenCodePresetSource);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class TerminalPreset {
	    name: string;
	    provider: string;
	    model: string;
	    model_haiku?: string;
	    model_sonnet?: string;
	    model_opus?: string;
	    parameters: Parameters;
	    opencode_cfg?: number[];
	    vision?: boolean;
	    video?: boolean;
	    vision_priority?: number;
	    vision_export?: boolean;
	    harness_sync?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new TerminalPreset(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.provider = source["provider"];
	        this.model = source["model"];
	        this.model_haiku = source["model_haiku"];
	        this.model_sonnet = source["model_sonnet"];
	        this.model_opus = source["model_opus"];
	        this.parameters = this.convertValues(source["parameters"], Parameters);
	        this.opencode_cfg = source["opencode_cfg"];
	        this.vision = source["vision"];
	        this.video = source["video"];
	        this.vision_priority = source["vision_priority"];
	        this.vision_export = source["vision_export"];
	        this.harness_sync = source["harness_sync"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class TerminalPresetsConfig {
	    anthropic?: Record<string, TerminalPreset>;
	    openai?: Record<string, TerminalPreset>;
	    claude_code?: Record<string, TerminalPreset>;
	    opencode?: Record<string, TerminalPreset>;
	    codex?: Record<string, TerminalPreset>;
	    pi?: Record<string, TerminalPreset>;
	    omp?: Record<string, TerminalPreset>;
	
	    static createFrom(source: any = {}) {
	        return new TerminalPresetsConfig(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.anthropic = this.convertValues(source["anthropic"], TerminalPreset, true);
	        this.openai = this.convertValues(source["openai"], TerminalPreset, true);
	        this.claude_code = this.convertValues(source["claude_code"], TerminalPreset, true);
	        this.opencode = this.convertValues(source["opencode"], TerminalPreset, true);
	        this.codex = this.convertValues(source["codex"], TerminalPreset, true);
	        this.pi = this.convertValues(source["pi"], TerminalPreset, true);
	        this.omp = this.convertValues(source["omp"], TerminalPreset, true);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ContextWindowConfig {
	    model_context_window?: number;
	    model_auto_compact_token_limit?: number;
	
	    static createFrom(source: any = {}) {
	        return new ContextWindowConfig(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.model_context_window = source["model_context_window"];
	        this.model_auto_compact_token_limit = source["model_auto_compact_token_limit"];
	    }
	}
	export class ThinkingConfig {
	    type: string;
	    budgetTokens?: number;
	
	    static createFrom(source: any = {}) {
	        return new ThinkingConfig(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.budgetTokens = source["budgetTokens"];
	    }
	}
	export class Parameters {
	    temperature?: number;
	    top_p?: number;
	    max_tokens?: number;
	    max_context_length?: number;
	    do_sample?: boolean;
	    thinking?: ThinkingConfig;
	    stream?: boolean;
	    context_window?: ContextWindowConfig;
	    reasoning_effort?: string;
	    pi_compat?: Record<string, any>;
	
	    static createFrom(source: any = {}) {
	        return new Parameters(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.temperature = source["temperature"];
	        this.top_p = source["top_p"];
	        this.max_tokens = source["max_tokens"];
	        this.max_context_length = source["max_context_length"];
	        this.do_sample = source["do_sample"];
	        this.thinking = this.convertValues(source["thinking"], ThinkingConfig);
	        this.stream = source["stream"];
	        this.context_window = this.convertValues(source["context_window"], ContextWindowConfig);
	        this.reasoning_effort = source["reasoning_effort"];
	        this.pi_compat = source["pi_compat"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Preset {
	    name: string;
	    model: string;
	    model_haiku?: string;
	    model_sonnet?: string;
	    model_opus?: string;
	    parameters: Parameters;
	    target?: string;
	    opencode_config?: number[];
	
	    static createFrom(source: any = {}) {
	        return new Preset(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.model = source["model"];
	        this.model_haiku = source["model_haiku"];
	        this.model_sonnet = source["model_sonnet"];
	        this.model_opus = source["model_opus"];
	        this.parameters = this.convertValues(source["parameters"], Parameters);
	        this.target = source["target"];
	        this.opencode_config = source["opencode_config"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class OpenAIFormat {
	    enabled: boolean;
	    api_key?: string;
	    base_url?: string;
	    organization?: string;
	    auth_key?: string;
	    wire_api?: string;
	    headers?: Record<string, string>;
	    auth_header?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new OpenAIFormat(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.enabled = source["enabled"];
	        this.api_key = source["api_key"];
	        this.base_url = source["base_url"];
	        this.organization = source["organization"];
	        this.auth_key = source["auth_key"];
	        this.wire_api = source["wire_api"];
	        this.headers = source["headers"];
	        this.auth_header = source["auth_header"];
	    }
	}
	export class Provider {
	    anthropic?: AnthropicFormat;
	    openai?: OpenAIFormat;
	    default_model: string;
	    url_history?: string[];
	    type?: string;
	    base_url?: string;
	    auth_key?: string;
	    presets?: Record<string, Preset>;
	
	    static createFrom(source: any = {}) {
	        return new Provider(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.anthropic = this.convertValues(source["anthropic"], AnthropicFormat);
	        this.openai = this.convertValues(source["openai"], OpenAIFormat);
	        this.default_model = source["default_model"];
	        this.url_history = source["url_history"];
	        this.type = source["type"];
	        this.base_url = source["base_url"];
	        this.auth_key = source["auth_key"];
	        this.presets = this.convertValues(source["presets"], Preset, true);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class PiLoginPreset {
	    name: string;
	    provider: string;
	    model: string;
	    thinking?: string;
	    context_window?: number;
	    max_tokens?: number;
	    vision?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new PiLoginPreset(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.provider = source["provider"];
	        this.model = source["model"];
	        this.thinking = source["thinking"];
	        this.context_window = source["context_window"];
	        this.max_tokens = source["max_tokens"];
	        this.vision = source["vision"];
	    }
	}
	export class AppConfig {
	    pi_login_presets?: Record<string, PiLoginPreset>;
	    models: Record<string, Provider>;
	    agent_teams: AgentTeamsConfig;
	    terminal_presets?: TerminalPresetsConfig;
	    opencode_presets?: Record<string, OpenCodePreset>;
	    modality_probe?: Record<string, ModalityProbeEntry>;
	    provider_quota?: Record<string, ProviderQuotaEntry>;
	    claude_account_rotation?: claudeaccounts.ClaudeAccountRotationConfig;
	    version: string;
	
	    static createFrom(source: any = {}) {
	        return new AppConfig(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.pi_login_presets = this.convertValues(source["pi_login_presets"], PiLoginPreset, true);
	        this.models = this.convertValues(source["models"], Provider, true);
	        this.agent_teams = this.convertValues(source["agent_teams"], AgentTeamsConfig);
	        this.terminal_presets = this.convertValues(source["terminal_presets"], TerminalPresetsConfig);
	        this.opencode_presets = this.convertValues(source["opencode_presets"], OpenCodePreset, true);
	        this.modality_probe = this.convertValues(source["modality_probe"], ModalityProbeEntry, true);
	        this.provider_quota = this.convertValues(source["provider_quota"], ProviderQuotaEntry, true);
	        this.claude_account_rotation = this.convertValues(source["claude_account_rotation"], claudeaccounts.ClaudeAccountRotationConfig);
	        this.version = source["version"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class MergedTerminalPreset {
	    key: string;
	    label: string;
	    provider: string;
	    model: string;
	    model_haiku?: string;
	    model_sonnet?: string;
	    model_opus?: string;
	    parameters: Parameters;
	    source: string;
	    vision?: boolean;
	    video?: boolean;
	    vision_priority?: number;
	    vision_export?: boolean;
	    harness_sync?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new MergedTerminalPreset(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.key = source["key"];
	        this.label = source["label"];
	        this.provider = source["provider"];
	        this.model = source["model"];
	        this.model_haiku = source["model_haiku"];
	        this.model_sonnet = source["model_sonnet"];
	        this.model_opus = source["model_opus"];
	        this.parameters = this.convertValues(source["parameters"], Parameters);
	        this.source = source["source"];
	        this.vision = source["vision"];
	        this.video = source["video"];
	        this.vision_priority = source["vision_priority"];
	        this.vision_export = source["vision_export"];
	        this.harness_sync = source["harness_sync"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class ModelModalities {
	    Vision: boolean;
	    Video: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ModelModalities(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.Vision = source["Vision"];
	        this.Video = source["Video"];
	    }
	}
	
	
	
	
	
	
	
	
	
	
	
	
	

}

export namespace contract {
	
	export class CLIAvailability {
	    cliType: string;
	    available: boolean;
	
	    static createFrom(source: any = {}) {
	        return new CLIAvailability(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.cliType = source["cliType"];
	        this.available = source["available"];
	    }
	}
	export class LaunchDefaults {
	    providerRef?: string;
	    presetRef?: string;
	    modelRef?: string;
	    shellRef?: string;
	
	    static createFrom(source: any = {}) {
	        return new LaunchDefaults(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.providerRef = source["providerRef"];
	        this.presetRef = source["presetRef"];
	        this.modelRef = source["modelRef"];
	        this.shellRef = source["shellRef"];
	    }
	}
	export class LaunchPresetOption {
	    ref: string;
	    label: string;
	    providerRef?: string;
	    modelRef?: string;
	
	    static createFrom(source: any = {}) {
	        return new LaunchPresetOption(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ref = source["ref"];
	        this.label = source["label"];
	        this.providerRef = source["providerRef"];
	        this.modelRef = source["modelRef"];
	    }
	}
	export class LaunchProviderOption {
	    ref: string;
	    label: string;
	    kind?: string;
	    defaultModel?: string;
	
	    static createFrom(source: any = {}) {
	        return new LaunchProviderOption(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ref = source["ref"];
	        this.label = source["label"];
	        this.kind = source["kind"];
	        this.defaultModel = source["defaultModel"];
	    }
	}
	export class CLILaunchSettings {
	    cliType: string;
	    providers: LaunchProviderOption[];
	    presets: LaunchPresetOption[];
	    defaults?: LaunchDefaults;
	
	    static createFrom(source: any = {}) {
	        return new CLILaunchSettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.cliType = source["cliType"];
	        this.providers = this.convertValues(source["providers"], LaunchProviderOption);
	        this.presets = this.convertValues(source["presets"], LaunchPresetOption);
	        this.defaults = this.convertValues(source["defaults"], LaunchDefaults);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ControlSnapshot {
	    state: string;
	    deviceName?: string;
	
	    static createFrom(source: any = {}) {
	        return new ControlSnapshot(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.state = source["state"];
	        this.deviceName = source["deviceName"];
	    }
	}
	export class LaunchPathOption {
	    path: string;
	    label: string;
	
	    static createFrom(source: any = {}) {
	        return new LaunchPathOption(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.label = source["label"];
	    }
	}
	export class LaunchSettings {
	    workdirs: LaunchPathOption[];
	    shells: LaunchPathOption[];
	    clis: CLILaunchSettings[];
	
	    static createFrom(source: any = {}) {
	        return new LaunchSettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.workdirs = this.convertValues(source["workdirs"], LaunchPathOption);
	        this.shells = this.convertValues(source["shells"], LaunchPathOption);
	        this.clis = this.convertValues(source["clis"], CLILaunchSettings);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class HostSummary {
	    apiVersion: string;
	    serverVersion: string;
	    cliAvailability: CLIAvailability[];
	    launchSettings?: LaunchSettings;
	
	    static createFrom(source: any = {}) {
	        return new HostSummary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.apiVersion = source["apiVersion"];
	        this.serverVersion = source["serverVersion"];
	        this.cliAvailability = this.convertValues(source["cliAvailability"], CLIAvailability);
	        this.launchSettings = this.convertValues(source["launchSettings"], LaunchSettings);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	
	
	
	export class SessionDetail {
	    id: string;
	    title: string;
	    cliType: string;
	    state: string;
	    control: ControlSnapshot;
	    lastActivityAt: string;
	    workdir: string;
	    startedAt: string;
	    earliestSeq: number;
	    latestSeq: number;
	
	    static createFrom(source: any = {}) {
	        return new SessionDetail(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.cliType = source["cliType"];
	        this.state = source["state"];
	        this.control = this.convertValues(source["control"], ControlSnapshot);
	        this.lastActivityAt = source["lastActivityAt"];
	        this.workdir = source["workdir"];
	        this.startedAt = source["startedAt"];
	        this.earliestSeq = source["earliestSeq"];
	        this.latestSeq = source["latestSeq"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SessionSummary {
	    id: string;
	    title: string;
	    cliType: string;
	    state: string;
	    control: ControlSnapshot;
	    lastActivityAt: string;
	
	    static createFrom(source: any = {}) {
	        return new SessionSummary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.cliType = source["cliType"];
	        this.state = source["state"];
	        this.control = this.convertValues(source["control"], ControlSnapshot);
	        this.lastActivityAt = source["lastActivityAt"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace dockerwsl {
	
	export class HealthReport {
	    available: boolean;
	    dockerDesktopPath: string;
	    engineExePath: string;
	    defaultDistro: string;
	    toolDistroPresent: boolean;
	    toolDistroRunning: boolean;
	    desktopProcessesRunning: number;
	    integrationMountBytes: number;
	    integrationMountState: string;
	    distroDockerBinInjected: boolean;
	    engineReady: boolean;
	    engineVersion: string;
	    recommendSelfHeal: boolean;
	    issues: string[];
	    // Go type: time
	    checkedAt: any;
	
	    static createFrom(source: any = {}) {
	        return new HealthReport(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.available = source["available"];
	        this.dockerDesktopPath = source["dockerDesktopPath"];
	        this.engineExePath = source["engineExePath"];
	        this.defaultDistro = source["defaultDistro"];
	        this.toolDistroPresent = source["toolDistroPresent"];
	        this.toolDistroRunning = source["toolDistroRunning"];
	        this.desktopProcessesRunning = source["desktopProcessesRunning"];
	        this.integrationMountBytes = source["integrationMountBytes"];
	        this.integrationMountState = source["integrationMountState"];
	        this.distroDockerBinInjected = source["distroDockerBinInjected"];
	        this.engineReady = source["engineReady"];
	        this.engineVersion = source["engineVersion"];
	        this.recommendSelfHeal = source["recommendSelfHeal"];
	        this.issues = source["issues"];
	        this.checkedAt = this.convertValues(source["checkedAt"], null);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SelfHealStep {
	    name: string;
	    ok: boolean;
	    detail: string;
	    durationMs: number;
	
	    static createFrom(source: any = {}) {
	        return new SelfHealStep(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.ok = source["ok"];
	        this.detail = source["detail"];
	        this.durationMs = source["durationMs"];
	    }
	}
	export class SelfHealReport {
	    success: boolean;
	    summary: string;
	    steps: SelfHealStep[];
	    healthBefore: HealthReport;
	    healthAfter: HealthReport;
	    // Go type: time
	    startedAt: any;
	    // Go type: time
	    finishedAt: any;
	
	    static createFrom(source: any = {}) {
	        return new SelfHealReport(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.success = source["success"];
	        this.summary = source["summary"];
	        this.steps = this.convertValues(source["steps"], SelfHealStep);
	        this.healthBefore = this.convertValues(source["healthBefore"], HealthReport);
	        this.healthAfter = this.convertValues(source["healthAfter"], HealthReport);
	        this.startedAt = this.convertValues(source["startedAt"], null);
	        this.finishedAt = this.convertValues(source["finishedAt"], null);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace envcheck {
	
	export class ResolutionAction {
	    type: string;
	    description: string;
	    command?: string;
	    tool?: string;
	    packageName?: string;
	    requiresConfirm?: boolean;
	    isPrimary?: boolean;
	    method?: string;
	
	    static createFrom(source: any = {}) {
	        return new ResolutionAction(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.description = source["description"];
	        this.command = source["command"];
	        this.tool = source["tool"];
	        this.packageName = source["packageName"];
	        this.requiresConfirm = source["requiresConfirm"];
	        this.isPrimary = source["isPrimary"];
	        this.method = source["method"];
	    }
	}
	export class CheckIssue {
	    severity: string;
	    code: string;
	    message: string;
	    detail?: string;
	    solutions?: ResolutionAction[];
	
	    static createFrom(source: any = {}) {
	        return new CheckIssue(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.severity = source["severity"];
	        this.code = source["code"];
	        this.message = source["message"];
	        this.detail = source["detail"];
	        this.solutions = this.convertValues(source["solutions"], ResolutionAction);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ClaudeConfigItem {
	    key: string;
	    filePath: string;
	    category: string;
	    required: boolean;
	    configured: boolean;
	    currentValue: string;
	    description: string;
	    defaultValue: string;
	
	    static createFrom(source: any = {}) {
	        return new ClaudeConfigItem(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.key = source["key"];
	        this.filePath = source["filePath"];
	        this.category = source["category"];
	        this.required = source["required"];
	        this.configured = source["configured"];
	        this.currentValue = source["currentValue"];
	        this.description = source["description"];
	        this.defaultValue = source["defaultValue"];
	    }
	}
	export class ClaudeConfigStatus {
	    configItems: ClaudeConfigItem[];
	    missingRequired: number;
	    allConfigured: boolean;
	    warnings: string[];
	
	    static createFrom(source: any = {}) {
	        return new ClaudeConfigStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.configItems = this.convertValues(source["configItems"], ClaudeConfigItem);
	        this.missingRequired = source["missingRequired"];
	        this.allConfigured = source["allConfigured"];
	        this.warnings = source["warnings"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class CheckStatus {
	    tool: string;
	    installed: boolean;
	    installMethod: string;
	    version: string;
	    hasUpdate: boolean;
	    latestVersion: string;
	    pathOk: boolean;
	    executablePath: string;
	    error: string;
	    // Go type: time
	    checkedAt: any;
	    systemPathOk: boolean;
	    pathState: string;
	    pathSource: string;
	    issues: CheckIssue[];
	    solutions: ResolutionAction[];
	    canInstall: boolean;
	    canInstallByMethod: Record<string, boolean>;
	    installBlockedReason: string;
	    config?: ClaudeConfigStatus;
	
	    static createFrom(source: any = {}) {
	        return new CheckStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.tool = source["tool"];
	        this.installed = source["installed"];
	        this.installMethod = source["installMethod"];
	        this.version = source["version"];
	        this.hasUpdate = source["hasUpdate"];
	        this.latestVersion = source["latestVersion"];
	        this.pathOk = source["pathOk"];
	        this.executablePath = source["executablePath"];
	        this.error = source["error"];
	        this.checkedAt = this.convertValues(source["checkedAt"], null);
	        this.systemPathOk = source["systemPathOk"];
	        this.pathState = source["pathState"];
	        this.pathSource = source["pathSource"];
	        this.issues = this.convertValues(source["issues"], CheckIssue);
	        this.solutions = this.convertValues(source["solutions"], ResolutionAction);
	        this.canInstall = source["canInstall"];
	        this.canInstallByMethod = source["canInstallByMethod"];
	        this.installBlockedReason = source["installBlockedReason"];
	        this.config = this.convertValues(source["config"], ClaudeConfigStatus);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	export class ConfigFixResult {
	    success: boolean;
	    message: string;
	    error?: string;
	    backupPath?: string;
	    changed: boolean;
	    previousValue?: string;
	
	    static createFrom(source: any = {}) {
	        return new ConfigFixResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.success = source["success"];
	        this.message = source["message"];
	        this.error = source["error"];
	        this.backupPath = source["backupPath"];
	        this.changed = source["changed"];
	        this.previousValue = source["previousValue"];
	    }
	}
	export class WSLSyncResult {
	    status: string;
	    distro?: string;
	    version?: string;
	    alreadyOK?: boolean;
	    message?: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new WSLSyncResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.status = source["status"];
	        this.distro = source["distro"];
	        this.version = source["version"];
	        this.alreadyOK = source["alreadyOK"];
	        this.message = source["message"];
	        this.error = source["error"];
	    }
	}
	export class InstallResult {
	    success: boolean;
	    message: string;
	    tool: string;
	    version: string;
	    error: string;
	    wsl?: WSLSyncResult;
	
	    static createFrom(source: any = {}) {
	        return new InstallResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.success = source["success"];
	        this.message = source["message"];
	        this.tool = source["tool"];
	        this.version = source["version"];
	        this.error = source["error"];
	        this.wsl = this.convertValues(source["wsl"], WSLSyncResult);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class OperationState {
	    id: string;
	    tool: string;
	    kind: string;
	    status: string;
	    step: string;
	    message: string;
	    progress: number;
	    // Go type: time
	    startedAt: any;
	    // Go type: time
	    updatedAt: any;
	    // Go type: time
	    finishedAt?: any;
	    result?: InstallResult;
	    error: string;
	    cacheRefreshed: boolean;
	
	    static createFrom(source: any = {}) {
	        return new OperationState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.tool = source["tool"];
	        this.kind = source["kind"];
	        this.status = source["status"];
	        this.step = source["step"];
	        this.message = source["message"];
	        this.progress = source["progress"];
	        this.startedAt = this.convertValues(source["startedAt"], null);
	        this.updatedAt = this.convertValues(source["updatedAt"], null);
	        this.finishedAt = this.convertValues(source["finishedAt"], null);
	        this.result = this.convertValues(source["result"], InstallResult);
	        this.error = source["error"];
	        this.cacheRefreshed = source["cacheRefreshed"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class OverallStatus {
	    allOk: boolean;
	    items: Record<string, CheckStatus>;
	    issues: string[];
	    // Go type: time
	    checkedAt: any;
	    checking: boolean;
	
	    static createFrom(source: any = {}) {
	        return new OverallStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.allOk = source["allOk"];
	        this.items = this.convertValues(source["items"], CheckStatus, true);
	        this.issues = source["issues"];
	        this.checkedAt = this.convertValues(source["checkedAt"], null);
	        this.checking = source["checking"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class EnvCheckSnapshot {
	    status?: OverallStatus;
	    operation?: OperationState;
	
	    static createFrom(source: any = {}) {
	        return new EnvCheckSnapshot(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.status = this.convertValues(source["status"], OverallStatus);
	        this.operation = this.convertValues(source["operation"], OperationState);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class FixActionResult {
	    success: boolean;
	    message: string;
	    error?: string;
	    profilePath?: string;
	    backupPath?: string;
	    addedPaths?: string[];
	    changed: boolean;
	    requiresRestart: boolean;
	    nextSteps?: string[];
	
	    static createFrom(source: any = {}) {
	        return new FixActionResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.success = source["success"];
	        this.message = source["message"];
	        this.error = source["error"];
	        this.profilePath = source["profilePath"];
	        this.backupPath = source["backupPath"];
	        this.addedPaths = source["addedPaths"];
	        this.changed = source["changed"];
	        this.requiresRestart = source["requiresRestart"];
	        this.nextSteps = source["nextSteps"];
	    }
	}
	
	
	
	

}

export namespace envvars {
	
	export class EnvVar {
	    key: string;
	    value: string;
	    allowPathValue?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new EnvVar(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.key = source["key"];
	        this.value = source["value"];
	        this.allowPathValue = source["allowPathValue"];
	    }
	}
	export class GlobalSyncStatus {
	    supported: boolean;
	    platform: string;
	    enabled: boolean;
	    managedKeys: string[];
	    managedCount: number;
	    message?: string;
	
	    static createFrom(source: any = {}) {
	        return new GlobalSyncStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.supported = source["supported"];
	        this.platform = source["platform"];
	        this.enabled = source["enabled"];
	        this.managedKeys = source["managedKeys"];
	        this.managedCount = source["managedCount"];
	        this.message = source["message"];
	    }
	}

}

export namespace gitassist {
	
	export class BranchInfo {
	    name: string;
	    current: boolean;
	
	    static createFrom(source: any = {}) {
	        return new BranchInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.current = source["current"];
	    }
	}
	export class RepoStatus {
	    isGitRepo: boolean;
	    branch: string;
	    upstream: string;
	    ahead: number;
	    behind: number;
	    staged: number;
	    unstaged: number;
	    untracked: number;
	    remoteUrl: string;
	
	    static createFrom(source: any = {}) {
	        return new RepoStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.isGitRepo = source["isGitRepo"];
	        this.branch = source["branch"];
	        this.upstream = source["upstream"];
	        this.ahead = source["ahead"];
	        this.behind = source["behind"];
	        this.staged = source["staged"];
	        this.unstaged = source["unstaged"];
	        this.untracked = source["untracked"];
	        this.remoteUrl = source["remoteUrl"];
	    }
	}

}

export namespace logging {
	
	export class Entry {
	    time: string;
	    level: string;
	    source: string;
	    message: string;
	    detail?: string;
	
	    static createFrom(source: any = {}) {
	        return new Entry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.time = source["time"];
	        this.level = source["level"];
	        this.source = source["source"];
	        this.message = source["message"];
	        this.detail = source["detail"];
	    }
	}

}

export namespace main {
	
	export class AgentCLISkillInstallStatus {
	    target: string;
	    path: string;
	    status: string;
	
	    static createFrom(source: any = {}) {
	        return new AgentCLISkillInstallStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.target = source["target"];
	        this.path = source["path"];
	        this.status = source["status"];
	    }
	}
	export class AgentCLIInstallStatus {
	    shimPath: string;
	    shimStatus: string;
	    skills: AgentCLISkillInstallStatus[];
	    commandCount: number;
	    command: string;
	
	    static createFrom(source: any = {}) {
	        return new AgentCLIInstallStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.shimPath = source["shimPath"];
	        this.shimStatus = source["shimStatus"];
	        this.skills = this.convertValues(source["skills"], AgentCLISkillInstallStatus);
	        this.commandCount = source["commandCount"];
	        this.command = source["command"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class AgentCLIStatus {
	    enabled: boolean;
	    running: boolean;
	    url: string;
	    endpointPath: string;
	    pid: number;
	    startedAt: string;
	    lastError: string;
	
	    static createFrom(source: any = {}) {
	        return new AgentCLIStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.enabled = source["enabled"];
	        this.running = source["running"];
	        this.url = source["url"];
	        this.endpointPath = source["endpointPath"];
	        this.pid = source["pid"];
	        this.startedAt = source["startedAt"];
	        this.lastError = source["lastError"];
	    }
	}
	export class ClaudeAccountHealthDTO {
	    claudeGrant: string;
	    piGrant: string;
	    identityStatus?: string;
	    reasonCode?: string;
	
	    static createFrom(source: any = {}) {
	        return new ClaudeAccountHealthDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.claudeGrant = source["claudeGrant"];
	        this.piGrant = source["piGrant"];
	        this.identityStatus = source["identityStatus"];
	        this.reasonCode = source["reasonCode"];
	    }
	}
	export class ClaudeAccountDTO {
	    id: string;
	    alias: string;
	    createdAt: string;
	    updatedAt: string;
	    emailMasked?: string;
	    seatTier?: string;
	    active: boolean;
	    health: ClaudeAccountHealthDTO;
	    claudeExpiresAt?: string;
	
	    static createFrom(source: any = {}) {
	        return new ClaudeAccountDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.alias = source["alias"];
	        this.createdAt = source["createdAt"];
	        this.updatedAt = source["updatedAt"];
	        this.emailMasked = source["emailMasked"];
	        this.seatTier = source["seatTier"];
	        this.active = source["active"];
	        this.health = this.convertValues(source["health"], ClaudeAccountHealthDTO);
	        this.claudeExpiresAt = source["claudeExpiresAt"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class ClaudeAccountNativeStateDTO {
	    hasJournal: boolean;
	    journalPhase?: string;
	    classifications?: Record<string, string>;
	    matchesActiveSnapshot: boolean;
	    externalChangeSuspected: boolean;
	    activeId?: string;
	    generation: number;
	
	    static createFrom(source: any = {}) {
	        return new ClaudeAccountNativeStateDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.hasJournal = source["hasJournal"];
	        this.journalPhase = source["journalPhase"];
	        this.classifications = source["classifications"];
	        this.matchesActiveSnapshot = source["matchesActiveSnapshot"];
	        this.externalChangeSuspected = source["externalChangeSuspected"];
	        this.activeId = source["activeId"];
	        this.generation = source["generation"];
	    }
	}
	export class ClaudeAccountOperationDTO {
	    id: string;
	    kind: string;
	    stage: string;
	    state: string;
	    changed: boolean;
	    activeGeneration: number;
	    code?: string;
	    warnings?: string[];
	    inspect?: ClaudeAccountNativeStateDTO;
	
	    static createFrom(source: any = {}) {
	        return new ClaudeAccountOperationDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.kind = source["kind"];
	        this.stage = source["stage"];
	        this.state = source["state"];
	        this.changed = source["changed"];
	        this.activeGeneration = source["activeGeneration"];
	        this.code = source["code"];
	        this.warnings = source["warnings"];
	        this.inspect = this.convertValues(source["inspect"], ClaudeAccountNativeStateDTO);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ClaudeAccountReconcileResultDTO {
	    operationId?: string;
	    inspect?: ClaudeAccountNativeStateDTO;
	
	    static createFrom(source: any = {}) {
	        return new ClaudeAccountReconcileResultDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.operationId = source["operationId"];
	        this.inspect = this.convertValues(source["inspect"], ClaudeAccountNativeStateDTO);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ClaudeAccountRotationConfigDTO {
	    schema_version: number;
	    enabled: boolean;
	    strategy: string;
	    threshold_percent: number;
	    cooldown_seconds: number;
	    hysteresis_points: number;
	    manual_respect_seconds: number;
	    acknowledged_risk_version?: string;
	
	    static createFrom(source: any = {}) {
	        return new ClaudeAccountRotationConfigDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.schema_version = source["schema_version"];
	        this.enabled = source["enabled"];
	        this.strategy = source["strategy"];
	        this.threshold_percent = source["threshold_percent"];
	        this.cooldown_seconds = source["cooldown_seconds"];
	        this.hysteresis_points = source["hysteresis_points"];
	        this.manual_respect_seconds = source["manual_respect_seconds"];
	        this.acknowledged_risk_version = source["acknowledged_risk_version"];
	    }
	}
	export class ClaudeAccountsPoolDTO {
	    capability: string;
	    state: string;
	    revision: number;
	    activeGeneration: number;
	    activeId?: string;
	    accounts: ClaudeAccountDTO[];
	    operation?: ClaudeAccountOperationDTO;
	    pauseReason?: string;
	    rotationEnabled: boolean;
	    rotationConfig?: ClaudeAccountRotationConfigDTO;
	    enrollmentId?: string;
	    transactionKind?: string;
	    enrollmentDrifted?: boolean;
	    recoveryActions?: string[];
	
	    static createFrom(source: any = {}) {
	        return new ClaudeAccountsPoolDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.capability = source["capability"];
	        this.state = source["state"];
	        this.revision = source["revision"];
	        this.activeGeneration = source["activeGeneration"];
	        this.activeId = source["activeId"];
	        this.accounts = this.convertValues(source["accounts"], ClaudeAccountDTO);
	        this.operation = this.convertValues(source["operation"], ClaudeAccountOperationDTO);
	        this.pauseReason = source["pauseReason"];
	        this.rotationEnabled = source["rotationEnabled"];
	        this.rotationConfig = this.convertValues(source["rotationConfig"], ClaudeAccountRotationConfigDTO);
	        this.enrollmentId = source["enrollmentId"];
	        this.transactionKind = source["transactionKind"];
	        this.enrollmentDrifted = source["enrollmentDrifted"];
	        this.recoveryActions = source["recoveryActions"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ClaudeMarketplaceForImport {
	    name: string;
	    source: string;
	    repo?: string;
	    url?: string;
	    imported: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ClaudeMarketplaceForImport(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.source = source["source"];
	        this.repo = source["repo"];
	        this.url = source["url"];
	        this.imported = source["imported"];
	    }
	}
	export class LegacySharedExtensionsSummary {
	    path: string;
	    skills: number;
	    mcp: number;
	
	    static createFrom(source: any = {}) {
	        return new LegacySharedExtensionsSummary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.skills = source["skills"];
	        this.mcp = source["mcp"];
	    }
	}
	export class ModalityProbeNowResult {
	    conclusive: boolean;
	    vision: boolean;
	    video: boolean;
	    source?: string;
	    message: string;
	
	    static createFrom(source: any = {}) {
	        return new ModalityProbeNowResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.conclusive = source["conclusive"];
	        this.vision = source["vision"];
	        this.video = source["video"];
	        this.source = source["source"];
	        this.message = source["message"];
	    }
	}
	export class OpenRemoteWebUIResult {
	    url: string;
	    port: number;
	    running: boolean;
	
	    static createFrom(source: any = {}) {
	        return new OpenRemoteWebUIResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.url = source["url"];
	        this.port = source["port"];
	        this.running = source["running"];
	    }
	}
	export class PiPluginOpOutcome {
	    target: string;
	    ok: boolean;
	    outcome: string;
	    errCode?: string;
	    detail?: string;
	    output?: string;
	    pinnedRef?: string;
	    refKind?: string;
	
	    static createFrom(source: any = {}) {
	        return new PiPluginOpOutcome(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.target = source["target"];
	        this.ok = source["ok"];
	        this.outcome = source["outcome"];
	        this.errCode = source["errCode"];
	        this.detail = source["detail"];
	        this.output = source["output"];
	        this.pinnedRef = source["pinnedRef"];
	        this.refKind = source["refKind"];
	    }
	}
	export class PiPluginTargetedResult {
	    target: string;
	    results: PiPluginOpOutcome[];
	
	    static createFrom(source: any = {}) {
	        return new PiPluginTargetedResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.target = source["target"];
	        this.results = this.convertValues(source["results"], PiPluginOpOutcome);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class PiPluginWSLStatus {
	    distro: string;
	    available: boolean;
	    reason?: string;
	    snapshot: wslsupply.WSLPluginSnapshot;
	    summary: wslsupply.PluginRegistrationSummary;
	
	    static createFrom(source: any = {}) {
	        return new PiPluginWSLStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.distro = source["distro"];
	        this.available = source["available"];
	        this.reason = source["reason"];
	        this.snapshot = this.convertValues(source["snapshot"], wslsupply.WSLPluginSnapshot);
	        this.summary = this.convertValues(source["summary"], wslsupply.PluginRegistrationSummary);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class RemoteClientConnectResult {
	    host: remoteclient.HostEntry;
	    summary: contract.HostSummary;
	
	    static createFrom(source: any = {}) {
	        return new RemoteClientConnectResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.host = this.convertValues(source["host"], remoteclient.HostEntry);
	        this.summary = this.convertValues(source["summary"], contract.HostSummary);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class RemoteClientTerminalAttachResult {
	    sessionId: string;
	    state: string;
	
	    static createFrom(source: any = {}) {
	        return new RemoteClientTerminalAttachResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.sessionId = source["sessionId"];
	        this.state = source["state"];
	    }
	}
	export class RemoteWebUIStatusResult {
	    openable: boolean;
	    reason: string;
	    url: string;
	    port: number;
	    running: boolean;
	    mobileWebRoot: string;
	    mobileWebRootConfigured: boolean;
	    mobileWebRootExists: boolean;
	    mobileWebEmbedded: boolean;
	    mobileWebAvailable: boolean;
	    hostSummaryDegraded: boolean;
	
	    static createFrom(source: any = {}) {
	        return new RemoteWebUIStatusResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.openable = source["openable"];
	        this.reason = source["reason"];
	        this.url = source["url"];
	        this.port = source["port"];
	        this.running = source["running"];
	        this.mobileWebRoot = source["mobileWebRoot"];
	        this.mobileWebRootConfigured = source["mobileWebRootConfigured"];
	        this.mobileWebRootExists = source["mobileWebRootExists"];
	        this.mobileWebEmbedded = source["mobileWebEmbedded"];
	        this.mobileWebAvailable = source["mobileWebAvailable"];
	        this.hostSummaryDegraded = source["hostSummaryDegraded"];
	    }
	}
	export class SessionControlHoldView {
	    sessionID: string;
	    deviceID: string;
	    deviceName: string;
	    inGrace: boolean;
	
	    static createFrom(source: any = {}) {
	        return new SessionControlHoldView(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.sessionID = source["sessionID"];
	        this.deviceID = source["deviceID"];
	        this.deviceName = source["deviceName"];
	        this.inGrace = source["inGrace"];
	    }
	}
	export class SharedMcpImportFilePreview {
	    entries: sharedmcp.ImportPreviewEntry[];
	    fileName: string;
	    ticket: string;
	
	    static createFrom(source: any = {}) {
	        return new SharedMcpImportFilePreview(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.entries = this.convertValues(source["entries"], sharedmcp.ImportPreviewEntry);
	        this.fileName = source["fileName"];
	        this.ticket = source["ticket"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SharedMcpOverview {
	    entries: sharedmcp.EntryOverview[];
	    registryExists: boolean;
	    registryPath: string;
	    enginesMeta: sharedmcp.EngineMeta[];
	
	    static createFrom(source: any = {}) {
	        return new SharedMcpOverview(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.entries = this.convertValues(source["entries"], sharedmcp.EntryOverview);
	        this.registryExists = source["registryExists"];
	        this.registryPath = source["registryPath"];
	        this.enginesMeta = this.convertValues(source["enginesMeta"], sharedmcp.EngineMeta);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SharedMcpImportOutcome {
	    imported: string[];
	    skipped: sharedmcp.ImportSkipped[];
	    overview: SharedMcpOverview;
	
	    static createFrom(source: any = {}) {
	        return new SharedMcpImportOutcome(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.imported = source["imported"];
	        this.skipped = this.convertValues(source["skipped"], sharedmcp.ImportSkipped);
	        this.overview = this.convertValues(source["overview"], SharedMcpOverview);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SharedMcpImportPreview {
	    entries: sharedmcp.ImportPreviewEntry[];
	
	    static createFrom(source: any = {}) {
	        return new SharedMcpImportPreview(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.entries = this.convertValues(source["entries"], sharedmcp.ImportPreviewEntry);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class SharedSkillView {
	    name: string;
	    displayName: string;
	    description: string;
	    version: string;
	    author: string;
	    enabled: boolean;
	    path: string;
	    hasSkillMd: boolean;
	    marketOrigin?: sharedmarket.SkillOrigin;
	    managed: boolean;
	    managedStatus?: string;
	
	    static createFrom(source: any = {}) {
	        return new SharedSkillView(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.displayName = source["displayName"];
	        this.description = source["description"];
	        this.version = source["version"];
	        this.author = source["author"];
	        this.enabled = source["enabled"];
	        this.path = source["path"];
	        this.hasSkillMd = source["hasSkillMd"];
	        this.marketOrigin = this.convertValues(source["marketOrigin"], sharedmarket.SkillOrigin);
	        this.managed = source["managed"];
	        this.managedStatus = source["managedStatus"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SharedSkillsImportResult {
	    imported: sharedskills.Skill[];
	    skipped: string[];
	    views: SharedSkillView[];
	
	    static createFrom(source: any = {}) {
	        return new SharedSkillsImportResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.imported = this.convertValues(source["imported"], sharedskills.Skill);
	        this.skipped = source["skipped"];
	        this.views = this.convertValues(source["views"], SharedSkillView);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SystemProxyStatus {
	    supported: boolean;
	    enabled: boolean;
	    host: string;
	    port: number;
	    reachable: boolean;
	    configuredHost: string;
	    configuredPort: number;
	
	    static createFrom(source: any = {}) {
	        return new SystemProxyStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.supported = source["supported"];
	        this.enabled = source["enabled"];
	        this.host = source["host"];
	        this.port = source["port"];
	        this.reachable = source["reachable"];
	        this.configuredHost = source["configuredHost"];
	        this.configuredPort = source["configuredPort"];
	    }
	}
	export class WSLSkillSummary {
	    name: string;
	    state: string;
	    detail: string;
	    incompatible?: string[];
	    excluded: number;
	    files: number;
	    bytes: number;
	    selectable: boolean;
	    actions: string[];
	
	    static createFrom(source: any = {}) {
	        return new WSLSkillSummary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.state = source["state"];
	        this.detail = source["detail"];
	        this.incompatible = source["incompatible"];
	        this.excluded = source["excluded"];
	        this.files = source["files"];
	        this.bytes = source["bytes"];
	        this.selectable = source["selectable"];
	        this.actions = source["actions"];
	    }
	}
	export class WSLSkillsSupplyStatus {
	    distro: string;
	    available: boolean;
	    reason?: string;
	    rootMissing: boolean;
	    scanStarted: boolean;
	    scanRunning: boolean;
	    scanScanned: number;
	    scanTotal: number;
	    scanIncomplete: boolean;
	    skills: WSLSkillSummary[];
	
	    static createFrom(source: any = {}) {
	        return new WSLSkillsSupplyStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.distro = source["distro"];
	        this.available = source["available"];
	        this.reason = source["reason"];
	        this.rootMissing = source["rootMissing"];
	        this.scanStarted = source["scanStarted"];
	        this.scanRunning = source["scanRunning"];
	        this.scanScanned = source["scanScanned"];
	        this.scanTotal = source["scanTotal"];
	        this.scanIncomplete = source["scanIncomplete"];
	        this.skills = this.convertValues(source["skills"], WSLSkillSummary);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class WSLConfigUnitDetail {
	    unit: string;
	    relPath: string;
	    policy: string;
	    state: string;
	    detail: string;
	    actions: string[];
	
	    static createFrom(source: any = {}) {
	        return new WSLConfigUnitDetail(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.unit = source["unit"];
	        this.relPath = source["relPath"];
	        this.policy = source["policy"];
	        this.state = source["state"];
	        this.detail = source["detail"];
	        this.actions = source["actions"];
	    }
	}
	export class WSLCliSupplyStatus {
	    distro: string;
	    available: boolean;
	    reason?: string;
	    units: WSLConfigUnitDetail[];
	    resources: WSLSkillsSupplyStatus;
	
	    static createFrom(source: any = {}) {
	        return new WSLCliSupplyStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.distro = source["distro"];
	        this.available = source["available"];
	        this.reason = source["reason"];
	        this.units = this.convertValues(source["units"], WSLConfigUnitDetail);
	        this.resources = this.convertValues(source["resources"], WSLSkillsSupplyStatus);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class WSLConfigSupplyFace {
	    key: string;
	    label: string;
	    state: string;
	    detail: string;
	    lastCheck: string;
	
	    static createFrom(source: any = {}) {
	        return new WSLConfigSupplyFace(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.key = source["key"];
	        this.label = source["label"];
	        this.state = source["state"];
	        this.detail = source["detail"];
	        this.lastCheck = source["lastCheck"];
	    }
	}
	export class WSLConfigSupplyStatus {
	    distro: string;
	    available: boolean;
	    reason?: string;
	    faces: WSLConfigSupplyFace[];
	    pendingPush: boolean;
	    unified: boolean;
	
	    static createFrom(source: any = {}) {
	        return new WSLConfigSupplyStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.distro = source["distro"];
	        this.available = source["available"];
	        this.reason = source["reason"];
	        this.faces = this.convertValues(source["faces"], WSLConfigSupplyFace);
	        this.pendingPush = source["pendingPush"];
	        this.unified = source["unified"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class WSLConfigUnitKeyPreview {
	    key: string;
	    action: string;
	    reason: string;
	    before?: string;
	    after?: string;
	    selected: boolean;
	    importable: boolean;
	
	    static createFrom(source: any = {}) {
	        return new WSLConfigUnitKeyPreview(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.key = source["key"];
	        this.action = source["action"];
	        this.reason = source["reason"];
	        this.before = source["before"];
	        this.after = source["after"];
	        this.selected = source["selected"];
	        this.importable = source["importable"];
	    }
	}
	export class WSLConfigUnitOutcome {
	    unit: string;
	    outcome: string;
	    detail: string;
	
	    static createFrom(source: any = {}) {
	        return new WSLConfigUnitOutcome(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.unit = source["unit"];
	        this.outcome = source["outcome"];
	        this.detail = source["detail"];
	    }
	}
	export class WSLConfigUnitPreview {
	    unit: string;
	    relPath: string;
	    policy: string;
	    action: string;
	    blockedReason?: string;
	    frozen: boolean;
	    targetHash: string;
	    notes?: string[];
	    keys: WSLConfigUnitKeyPreview[];
	
	    static createFrom(source: any = {}) {
	        return new WSLConfigUnitPreview(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.unit = source["unit"];
	        this.relPath = source["relPath"];
	        this.policy = source["policy"];
	        this.action = source["action"];
	        this.blockedReason = source["blockedReason"];
	        this.frozen = source["frozen"];
	        this.targetHash = source["targetHash"];
	        this.notes = source["notes"];
	        this.keys = this.convertValues(source["keys"], WSLConfigUnitKeyPreview);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class WSLOpenCodeMCPEntry {
	    name: string;
	    remote: boolean;
	    nativeCommand: string;
	    needsAdapt: boolean;
	    reason: string;
	    globalConflict: boolean;
	    overrideGlobal: boolean;
	
	    static createFrom(source: any = {}) {
	        return new WSLOpenCodeMCPEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.remote = source["remote"];
	        this.nativeCommand = source["nativeCommand"];
	        this.needsAdapt = source["needsAdapt"];
	        this.reason = source["reason"];
	        this.globalConflict = source["globalConflict"];
	        this.overrideGlobal = source["overrideGlobal"];
	    }
	}
	export class WSLPluginTargetEntry {
	    cli: string;
	    support: string;
	    detail: string;
	
	    static createFrom(source: any = {}) {
	        return new WSLPluginTargetEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.cli = source["cli"];
	        this.support = source["support"];
	        this.detail = source["detail"];
	    }
	}
	export class WSLSharedSkillsRootStatus {
	    distro: string;
	    state: string;
	    target?: string;
	    backup?: string;
	    detail: string;
	    checked: boolean;
	
	    static createFrom(source: any = {}) {
	        return new WSLSharedSkillsRootStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.distro = source["distro"];
	        this.state = source["state"];
	        this.target = source["target"];
	        this.backup = source["backup"];
	        this.detail = source["detail"];
	        this.checked = source["checked"];
	    }
	}
	export class WSLSkillPreview {
	    name: string;
	    portable: boolean;
	    action: string;
	    blockedReason?: string;
	    frozen: boolean;
	    targetHash: string;
	    incompatible?: string[];
	    excluded: number;
	    notes?: string[];
	
	    static createFrom(source: any = {}) {
	        return new WSLSkillPreview(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.portable = source["portable"];
	        this.action = source["action"];
	        this.blockedReason = source["blockedReason"];
	        this.frozen = source["frozen"];
	        this.targetHash = source["targetHash"];
	        this.incompatible = source["incompatible"];
	        this.excluded = source["excluded"];
	        this.notes = source["notes"];
	    }
	}
	

}

export namespace ompplugin {
	
	export class CommandResult {
	    success: boolean;
	    output: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new CommandResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.success = source["success"];
	        this.output = source["output"];
	        this.error = source["error"];
	    }
	}
	export class Plugin {
	    id: string;
	    name: string;
	    version?: string;
	    kind: string;
	    enabled: boolean;
	    enabledFeatures?: string[];
	    description?: string;
	    scope?: string;
	    installPath?: string;
	
	    static createFrom(source: any = {}) {
	        return new Plugin(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.version = source["version"];
	        this.kind = source["kind"];
	        this.enabled = source["enabled"];
	        this.enabledFeatures = source["enabledFeatures"];
	        this.description = source["description"];
	        this.scope = source["scope"];
	        this.installPath = source["installPath"];
	    }
	}
	export class ResourceInfo {
	    name: string;
	    filePath: string;
	
	    static createFrom(source: any = {}) {
	        return new ResourceInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.filePath = source["filePath"];
	    }
	}
	export class PluginDetail {
	    id: string;
	    name: string;
	    version?: string;
	    kind: string;
	    enabled: boolean;
	    enabledFeatures?: string[];
	    description?: string;
	    scope?: string;
	    installPath?: string;
	    skills: ResourceInfo[];
	
	    static createFrom(source: any = {}) {
	        return new PluginDetail(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.version = source["version"];
	        this.kind = source["kind"];
	        this.enabled = source["enabled"];
	        this.enabledFeatures = source["enabledFeatures"];
	        this.description = source["description"];
	        this.scope = source["scope"];
	        this.installPath = source["installPath"];
	        this.skills = this.convertValues(source["skills"], ResourceInfo);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class PluginsData {
	    installed: Plugin[];
	    warnings?: string[];
	
	    static createFrom(source: any = {}) {
	        return new PluginsData(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.installed = this.convertValues(source["installed"], Plugin);
	        this.warnings = source["warnings"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace opencodeplugin {
	
	export class CommandResult {
	    success: boolean;
	    output: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new CommandResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.success = source["success"];
	        this.output = source["output"];
	        this.error = source["error"];
	    }
	}
	export class Plugin {
	    id: string;
	    spec: string;
	    name: string;
	    version?: string;
	    description?: string;
	    author?: string;
	    repository?: string;
	    source: string;
	    scope: string;
	    enabled: boolean;
	    installPath?: string;
	    manifestPath?: string;
	    lastUpdated?: string;
	    targets: string[];
	
	    static createFrom(source: any = {}) {
	        return new Plugin(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.spec = source["spec"];
	        this.name = source["name"];
	        this.version = source["version"];
	        this.description = source["description"];
	        this.author = source["author"];
	        this.repository = source["repository"];
	        this.source = source["source"];
	        this.scope = source["scope"];
	        this.enabled = source["enabled"];
	        this.installPath = source["installPath"];
	        this.manifestPath = source["manifestPath"];
	        this.lastUpdated = source["lastUpdated"];
	        this.targets = source["targets"];
	    }
	}
	export class ResourceInfo {
	    name: string;
	    filePath: string;
	
	    static createFrom(source: any = {}) {
	        return new ResourceInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.filePath = source["filePath"];
	    }
	}
	export class PluginDetail {
	    id: string;
	    spec: string;
	    name: string;
	    version?: string;
	    description?: string;
	    author?: string;
	    repository?: string;
	    source: string;
	    scope: string;
	    enabled: boolean;
	    installPath?: string;
	    manifestPath?: string;
	    lastUpdated?: string;
	    targets: string[];
	    skills: ResourceInfo[];
	    agents: ResourceInfo[];
	    commands: ResourceInfo[];
	    hooks: ResourceInfo[];
	    hasMcp: boolean;
	
	    static createFrom(source: any = {}) {
	        return new PluginDetail(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.spec = source["spec"];
	        this.name = source["name"];
	        this.version = source["version"];
	        this.description = source["description"];
	        this.author = source["author"];
	        this.repository = source["repository"];
	        this.source = source["source"];
	        this.scope = source["scope"];
	        this.enabled = source["enabled"];
	        this.installPath = source["installPath"];
	        this.manifestPath = source["manifestPath"];
	        this.lastUpdated = source["lastUpdated"];
	        this.targets = source["targets"];
	        this.skills = this.convertValues(source["skills"], ResourceInfo);
	        this.agents = this.convertValues(source["agents"], ResourceInfo);
	        this.commands = this.convertValues(source["commands"], ResourceInfo);
	        this.hooks = this.convertValues(source["hooks"], ResourceInfo);
	        this.hasMcp = source["hasMcp"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class PluginsData {
	    installed: Plugin[];
	    warnings?: string[];
	
	    static createFrom(source: any = {}) {
	        return new PluginsData(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.installed = this.convertValues(source["installed"], Plugin);
	        this.warnings = source["warnings"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace paths {
	
	export class PathEntry {
	    path: string;
	    label: string;
	
	    static createFrom(source: any = {}) {
	        return new PathEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.label = source["label"];
	    }
	}
	export class PathsConfig {
	    paths: PathEntry[];
	    defaultPath: string;
	
	    static createFrom(source: any = {}) {
	        return new PathsConfig(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.paths = this.convertValues(source["paths"], PathEntry);
	        this.defaultPath = source["defaultPath"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace piconfig {
	
	export class ModelCatalogEntry {
	    id: string;
	    name?: string;
	    reasoning: boolean;
	    thinkingLevels?: string[];
	    contextWindow?: number;
	    maxTokens?: number;
	
	    static createFrom(source: any = {}) {
	        return new ModelCatalogEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.reasoning = source["reasoning"];
	        this.thinkingLevels = source["thinkingLevels"];
	        this.contextWindow = source["contextWindow"];
	        this.maxTokens = source["maxTokens"];
	    }
	}
	export class PiLoginProvider {
	    id: string;
	    provider: string;
	    cli: string;
	    source: string;
	    models: ModelCatalogEntry[];
	
	    static createFrom(source: any = {}) {
	        return new PiLoginProvider(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.provider = source["provider"];
	        this.cli = source["cli"];
	        this.source = source["source"];
	        this.models = this.convertValues(source["models"], ModelCatalogEntry);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace piplugin {
	
	export class CommandResult {
	    success: boolean;
	    output: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new CommandResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.success = source["success"];
	        this.output = source["output"];
	        this.error = source["error"];
	    }
	}
	export class Package {
	    id: string;
	    source: string;
	    sourceType: string;
	    name: string;
	    version?: string;
	    description?: string;
	    author?: string;
	    repository?: string;
	    scope: string;
	    enabled: boolean;
	    installPath?: string;
	    manifestPath?: string;
	    lastUpdated?: string;
	    pinned?: boolean;
	    extensions?: string[];
	    skills?: string[];
	    prompts?: string[];
	    themes?: string[];
	
	    static createFrom(source: any = {}) {
	        return new Package(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.source = source["source"];
	        this.sourceType = source["sourceType"];
	        this.name = source["name"];
	        this.version = source["version"];
	        this.description = source["description"];
	        this.author = source["author"];
	        this.repository = source["repository"];
	        this.scope = source["scope"];
	        this.enabled = source["enabled"];
	        this.installPath = source["installPath"];
	        this.manifestPath = source["manifestPath"];
	        this.lastUpdated = source["lastUpdated"];
	        this.pinned = source["pinned"];
	        this.extensions = source["extensions"];
	        this.skills = source["skills"];
	        this.prompts = source["prompts"];
	        this.themes = source["themes"];
	    }
	}
	export class ResourceInfo {
	    name: string;
	    filePath: string;
	    type: string;
	    disabled?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ResourceInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.filePath = source["filePath"];
	        this.type = source["type"];
	        this.disabled = source["disabled"];
	    }
	}
	export class PackageDetail {
	    id: string;
	    source: string;
	    sourceType: string;
	    name: string;
	    version?: string;
	    description?: string;
	    author?: string;
	    repository?: string;
	    scope: string;
	    enabled: boolean;
	    installPath?: string;
	    manifestPath?: string;
	    lastUpdated?: string;
	    pinned?: boolean;
	    extensions?: string[];
	    skills?: string[];
	    prompts?: string[];
	    themes?: string[];
	    resources: ResourceInfo[];
	    manifestDeclared: boolean;
	
	    static createFrom(source: any = {}) {
	        return new PackageDetail(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.source = source["source"];
	        this.sourceType = source["sourceType"];
	        this.name = source["name"];
	        this.version = source["version"];
	        this.description = source["description"];
	        this.author = source["author"];
	        this.repository = source["repository"];
	        this.scope = source["scope"];
	        this.enabled = source["enabled"];
	        this.installPath = source["installPath"];
	        this.manifestPath = source["manifestPath"];
	        this.lastUpdated = source["lastUpdated"];
	        this.pinned = source["pinned"];
	        this.extensions = source["extensions"];
	        this.skills = source["skills"];
	        this.prompts = source["prompts"];
	        this.themes = source["themes"];
	        this.resources = this.convertValues(source["resources"], ResourceInfo);
	        this.manifestDeclared = source["manifestDeclared"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class PackagesData {
	    installed: Package[];
	    warnings?: string[];
	
	    static createFrom(source: any = {}) {
	        return new PackagesData(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.installed = this.convertValues(source["installed"], Package);
	        this.warnings = source["warnings"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace platform {
	
	export class ShellDescriptor {
	    key: string;
	    label: string;
	    resolvedPath: string;
	    available: boolean;
	    isDefault: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ShellDescriptor(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.key = source["key"];
	        this.label = source["label"];
	        this.resolvedPath = source["resolvedPath"];
	        this.available = source["available"];
	        this.isDefault = source["isDefault"];
	    }
	}
	export class PlatformCapabilities {
	    platformId: string;
	    os: string;
	    arch: string;
	    embeddedTerminalSupported: boolean;
	    standaloneTerminalSupported: boolean;
	    systemTraySupported: boolean;
	    fileOpenSupported: boolean;
	    updateCheckSupported: boolean;
	    updateInstallSupported: boolean;
	    autoStartSupported: boolean;
	    singleInstanceSupported: boolean;
	    windowActivationSupported: boolean;
	    hideOnCloseSupported: boolean;
	    backgroundResidentSupported: boolean;
	    systemProxyControlSupported: boolean;
	    closeAction: string;
	    secureSecretStoreKind: string;
	    pathDiagnosticsSupported: boolean;
	    supportedShells: ShellDescriptor[];
	    defaultShellKey: string;
	
	    static createFrom(source: any = {}) {
	        return new PlatformCapabilities(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.platformId = source["platformId"];
	        this.os = source["os"];
	        this.arch = source["arch"];
	        this.embeddedTerminalSupported = source["embeddedTerminalSupported"];
	        this.standaloneTerminalSupported = source["standaloneTerminalSupported"];
	        this.systemTraySupported = source["systemTraySupported"];
	        this.fileOpenSupported = source["fileOpenSupported"];
	        this.updateCheckSupported = source["updateCheckSupported"];
	        this.updateInstallSupported = source["updateInstallSupported"];
	        this.autoStartSupported = source["autoStartSupported"];
	        this.singleInstanceSupported = source["singleInstanceSupported"];
	        this.windowActivationSupported = source["windowActivationSupported"];
	        this.hideOnCloseSupported = source["hideOnCloseSupported"];
	        this.backgroundResidentSupported = source["backgroundResidentSupported"];
	        this.systemProxyControlSupported = source["systemProxyControlSupported"];
	        this.closeAction = source["closeAction"];
	        this.secureSecretStoreKind = source["secureSecretStoreKind"];
	        this.pathDiagnosticsSupported = source["pathDiagnosticsSupported"];
	        this.supportedShells = this.convertValues(source["supportedShells"], ShellDescriptor);
	        this.defaultShellKey = source["defaultShellKey"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace plugin {
	
	export class AgentInfo {
	    name: string;
	    description: string;
	    filePath: string;
	
	    static createFrom(source: any = {}) {
	        return new AgentInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.description = source["description"];
	        this.filePath = source["filePath"];
	    }
	}
	export class CommandInfo {
	    name: string;
	    description?: string;
	    filePath: string;
	
	    static createFrom(source: any = {}) {
	        return new CommandInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.description = source["description"];
	        this.filePath = source["filePath"];
	    }
	}
	export class CommandResult {
	    success: boolean;
	    output: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new CommandResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.success = source["success"];
	        this.output = source["output"];
	        this.error = source["error"];
	    }
	}
	export class HookInfo {
	    name: string;
	    event: string;
	    type: string;
	    command?: string;
	    filePath: string;
	
	    static createFrom(source: any = {}) {
	        return new HookInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.event = source["event"];
	        this.type = source["type"];
	        this.command = source["command"];
	        this.filePath = source["filePath"];
	    }
	}
	export class InstalledPlugin {
	    id: string;
	    name: string;
	    marketplace: string;
	    version: string;
	    description?: string;
	    scope: string;
	    enabled: boolean;
	    installPath: string;
	    installedAt: string;
	    lastUpdated: string;
	    gitCommitSha?: string;
	
	    static createFrom(source: any = {}) {
	        return new InstalledPlugin(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.marketplace = source["marketplace"];
	        this.version = source["version"];
	        this.description = source["description"];
	        this.scope = source["scope"];
	        this.enabled = source["enabled"];
	        this.installPath = source["installPath"];
	        this.installedAt = source["installedAt"];
	        this.lastUpdated = source["lastUpdated"];
	        this.gitCommitSha = source["gitCommitSha"];
	    }
	}
	export class Marketplace {
	    name: string;
	    source: string;
	    repo?: string;
	    url?: string;
	    installLocation: string;
	    lastUpdated?: string;
	    autoUpdate?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Marketplace(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.source = source["source"];
	        this.repo = source["repo"];
	        this.url = source["url"];
	        this.installLocation = source["installLocation"];
	        this.lastUpdated = source["lastUpdated"];
	        this.autoUpdate = source["autoUpdate"];
	    }
	}
	export class SubItem {
	    type: string;
	    name: string;
	    path: string;
	    enabled: boolean;
	    globallyEnabled?: boolean;
	    selectable: boolean;
	
	    static createFrom(source: any = {}) {
	        return new SubItem(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.name = source["name"];
	        this.path = source["path"];
	        this.enabled = source["enabled"];
	        this.globallyEnabled = source["globallyEnabled"];
	        this.selectable = source["selectable"];
	    }
	}
	export class SkillInfo {
	    name: string;
	    description: string;
	    filePath: string;
	
	    static createFrom(source: any = {}) {
	        return new SkillInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.description = source["description"];
	        this.filePath = source["filePath"];
	    }
	}
	export class PluginManifest {
	    name: string;
	    version: string;
	    description: string;
	    author?: Record<string, string>;
	    license?: string;
	    keywords?: string[];
	    homepage?: string;
	    repository?: string;
	
	    static createFrom(source: any = {}) {
	        return new PluginManifest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.version = source["version"];
	        this.description = source["description"];
	        this.author = source["author"];
	        this.license = source["license"];
	        this.keywords = source["keywords"];
	        this.homepage = source["homepage"];
	        this.repository = source["repository"];
	    }
	}
	export class PluginDetail {
	    id: string;
	    name: string;
	    marketplace: string;
	    version: string;
	    description?: string;
	    scope: string;
	    enabled: boolean;
	    installPath: string;
	    installedAt: string;
	    lastUpdated: string;
	    gitCommitSha?: string;
	    manifest: PluginManifest;
	    skills: SkillInfo[];
	    agents: AgentInfo[];
	    commands: CommandInfo[];
	    hooks: HookInfo[];
	    hasMcp: boolean;
	    mcpServers?: Record<string, any>;
	    pluginType: string;
	    hasClaudeMd: boolean;
	    claudeMdPath?: string;
	    subItems: SubItem[];
	
	    static createFrom(source: any = {}) {
	        return new PluginDetail(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.marketplace = source["marketplace"];
	        this.version = source["version"];
	        this.description = source["description"];
	        this.scope = source["scope"];
	        this.enabled = source["enabled"];
	        this.installPath = source["installPath"];
	        this.installedAt = source["installedAt"];
	        this.lastUpdated = source["lastUpdated"];
	        this.gitCommitSha = source["gitCommitSha"];
	        this.manifest = this.convertValues(source["manifest"], PluginManifest);
	        this.skills = this.convertValues(source["skills"], SkillInfo);
	        this.agents = this.convertValues(source["agents"], AgentInfo);
	        this.commands = this.convertValues(source["commands"], CommandInfo);
	        this.hooks = this.convertValues(source["hooks"], HookInfo);
	        this.hasMcp = source["hasMcp"];
	        this.mcpServers = source["mcpServers"];
	        this.pluginType = source["pluginType"];
	        this.hasClaudeMd = source["hasClaudeMd"];
	        this.claudeMdPath = source["claudeMdPath"];
	        this.subItems = this.convertValues(source["subItems"], SubItem);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class SubItemRef {
	    type: string;
	    name: string;
	
	    static createFrom(source: any = {}) {
	        return new SubItemRef(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.name = source["name"];
	    }
	}
	export class PluginSubItemState {
	    pluginId: string;
	    disabledSubItems: SubItemRef[];
	
	    static createFrom(source: any = {}) {
	        return new PluginSubItemState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.pluginId = source["pluginId"];
	        this.disabledSubItems = this.convertValues(source["disabledSubItems"], SubItemRef);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	

}

export namespace remote {
	
	export class DeviceInfo {
	    id: string;
	    name: string;
	    pairedAt: string;
	    lastSeenAt: string;
	    credentialExpiresAt: string;
	    revokedAt?: string;
	
	    static createFrom(source: any = {}) {
	        return new DeviceInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.pairedAt = source["pairedAt"];
	        this.lastSeenAt = source["lastSeenAt"];
	        this.credentialExpiresAt = source["credentialExpiresAt"];
	        this.revokedAt = source["revokedAt"];
	    }
	}
	export class ExternalCleanupRecoveryItem {
	    sessionId: string;
	    kind: number;
	    reason: string;
	    state: string;
	    canConfirm: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ExternalCleanupRecoveryItem(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.sessionId = source["sessionId"];
	        this.kind = source["kind"];
	        this.reason = source["reason"];
	        this.state = source["state"];
	        this.canConfirm = source["canConfirm"];
	    }
	}
	export class ExternalCleanupRecoveryResult {
	    sessionId: string;
	    cleared: boolean;
	    fenceReleased: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ExternalCleanupRecoveryResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.sessionId = source["sessionId"];
	        this.cleared = source["cleared"];
	        this.fenceReleased = source["fenceReleased"];
	    }
	}
	export class ExternalCleanupRecoveryStatus {
	    version: number;
	    blocked: boolean;
	    items: ExternalCleanupRecoveryItem[];
	
	    static createFrom(source: any = {}) {
	        return new ExternalCleanupRecoveryStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.version = source["version"];
	        this.blocked = source["blocked"];
	        this.items = this.convertValues(source["items"], ExternalCleanupRecoveryItem);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class LanAddressInfo {
	    ip: string;
	    interface: string;
	    prefixLen: number;
	    private: boolean;
	    vpnLike: boolean;
	
	    static createFrom(source: any = {}) {
	        return new LanAddressInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ip = source["ip"];
	        this.interface = source["interface"];
	        this.prefixLen = source["prefixLen"];
	        this.private = source["private"];
	        this.vpnLike = source["vpnLike"];
	    }
	}
	export class PairingWindowInfo {
	    generation: number;
	    code: string;
	    expiresAt: string;
	    baseUrl?: string;
	    addressRequired: boolean;
	
	    static createFrom(source: any = {}) {
	        return new PairingWindowInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.generation = source["generation"];
	        this.code = source["code"];
	        this.expiresAt = source["expiresAt"];
	        this.baseUrl = source["baseUrl"];
	        this.addressRequired = source["addressRequired"];
	    }
	}
	export class PairingWindowStatus {
	    active: boolean;
	    generation?: number;
	    expiresAt?: string;
	    remainingAttempts?: number;
	
	    static createFrom(source: any = {}) {
	        return new PairingWindowStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.active = source["active"];
	        this.generation = source["generation"];
	        this.expiresAt = source["expiresAt"];
	        this.remainingAttempts = source["remainingAttempts"];
	    }
	}
	export class RevokeDeviceResult {
	    device: DeviceInfo;
	    alreadyRevoked: boolean;
	    terminationRequestedConnections: number;
	    eventOutcome: string;
	    durabilityDegraded: boolean;
	
	    static createFrom(source: any = {}) {
	        return new RevokeDeviceResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.device = this.convertValues(source["device"], DeviceInfo);
	        this.alreadyRevoked = source["alreadyRevoked"];
	        this.terminationRequestedConnections = source["terminationRequestedConnections"];
	        this.eventOutcome = source["eventOutcome"];
	        this.durabilityDegraded = source["durabilityDegraded"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SecurityEventRecord {
	    eventId: string;
	    kind: string;
	    occurredAt: string;
	    pairingGeneration?: number;
	    attempt?: number;
	    deviceId?: string;
	    carrier?: string;
	    routeClass?: string;
	    outcome?: string;
	
	    static createFrom(source: any = {}) {
	        return new SecurityEventRecord(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.eventId = source["eventId"];
	        this.kind = source["kind"];
	        this.occurredAt = source["occurredAt"];
	        this.pairingGeneration = source["pairingGeneration"];
	        this.attempt = source["attempt"];
	        this.deviceId = source["deviceId"];
	        this.carrier = source["carrier"];
	        this.routeClass = source["routeClass"];
	        this.outcome = source["outcome"];
	    }
	}
	export class SecurityHealthIssue {
	    code: string;
	    active: boolean;
	    acknowledged: boolean;
	    firstObservedAt: string;
	    lastObservedAt: string;
	    occurrences: number;
	    droppedEventIds: number;
	    recentEventIds: string[];
	
	    static createFrom(source: any = {}) {
	        return new SecurityHealthIssue(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.code = source["code"];
	        this.active = source["active"];
	        this.acknowledged = source["acknowledged"];
	        this.firstObservedAt = source["firstObservedAt"];
	        this.lastObservedAt = source["lastObservedAt"];
	        this.occurrences = source["occurrences"];
	        this.droppedEventIds = source["droppedEventIds"];
	        this.recentEventIds = source["recentEventIds"];
	    }
	}
	export class SecurityHealthSnapshot {
	    securityReady: boolean;
	    issues: SecurityHealthIssue[];
	
	    static createFrom(source: any = {}) {
	        return new SecurityHealthSnapshot(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.securityReady = source["securityReady"];
	        this.issues = this.convertValues(source["issues"], SecurityHealthIssue);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace remoteclient {
	
	export class ControlView {
	    state: string;
	    deviceName?: string;
	
	    static createFrom(source: any = {}) {
	        return new ControlView(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.state = source["state"];
	        this.deviceName = source["deviceName"];
	    }
	}
	export class HostEntry {
	    id: string;
	    displayName: string;
	    hostPort: string;
	    deviceId: string;
	    health: string;
	    // Go type: time
	    lastSeen: any;
	    hasLegacyToken: boolean;
	
	    static createFrom(source: any = {}) {
	        return new HostEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.displayName = source["displayName"];
	        this.hostPort = source["hostPort"];
	        this.deviceId = source["deviceId"];
	        this.health = source["health"];
	        this.lastSeen = this.convertValues(source["lastSeen"], null);
	        this.hasLegacyToken = source["hasLegacyToken"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class LegacyProviderSummary {
	    id: string;
	    name: string;
	    type: string;
	    baseURL: string;
	    model: string;
	
	    static createFrom(source: any = {}) {
	        return new LegacyProviderSummary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.type = source["type"];
	        this.baseURL = source["baseURL"];
	        this.model = source["model"];
	    }
	}
	export class PairingResult {
	    EntryID: string;
	    DeviceID: string;
	    DeviceName: string;
	    HostPort: string;
	    Summary: contract.HostSummary;
	
	    static createFrom(source: any = {}) {
	        return new PairingResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.EntryID = source["EntryID"];
	        this.DeviceID = source["DeviceID"];
	        this.DeviceName = source["DeviceName"];
	        this.HostPort = source["HostPort"];
	        this.Summary = this.convertValues(source["Summary"], contract.HostSummary);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ProbeResult {
	    State: string;
	    Summary?: contract.HostSummary;
	
	    static createFrom(source: any = {}) {
	        return new ProbeResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.State = source["State"];
	        this.Summary = this.convertValues(source["Summary"], contract.HostSummary);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace router {
	
	export class Interface {
	    name: string;
	    up: boolean;
	    selectable: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Interface(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.up = source["up"];
	        this.selectable = source["selectable"];
	    }
	}
	export class Rule {
	    id: string;
	    name: string;
	    provider?: string;
	    enabled: boolean;
	    domains: string[];
	    mode: string;
	    node: string;
	    port: number;
	
	    static createFrom(source: any = {}) {
	        return new Rule(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.provider = source["provider"];
	        this.enabled = source["enabled"];
	        this.domains = source["domains"];
	        this.mode = source["mode"];
	        this.node = source["node"];
	        this.port = source["port"];
	    }
	}
	export class Settings {
	    proxy_port: number;
	    rules: Rule[];
	    fallback_proxy: string;
	    fetch_proxy: string;
	    egress_mode: string;
	    bind_interface: string;
	    dns_server: string;
	
	    static createFrom(source: any = {}) {
	        return new Settings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.proxy_port = source["proxy_port"];
	        this.rules = this.convertValues(source["rules"], Rule);
	        this.fallback_proxy = source["fallback_proxy"];
	        this.fetch_proxy = source["fetch_proxy"];
	        this.egress_mode = source["egress_mode"];
	        this.bind_interface = source["bind_interface"];
	        this.dns_server = source["dns_server"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Status {
	    running: boolean;
	    pid: number;
	    core: string;
	    error: string;
	    revision: number;
	    logs: string;
	
	    static createFrom(source: any = {}) {
	        return new Status(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.running = source["running"];
	        this.pid = source["pid"];
	        this.core = source["core"];
	        this.error = source["error"];
	        this.revision = source["revision"];
	        this.logs = source["logs"];
	    }
	}
	export class TrafficGroup {
	    provider: string;
	    domain: string;
	    expected: string;
	    actual: string;
	    verdict: string;
	    count: number;
	
	    static createFrom(source: any = {}) {
	        return new TrafficGroup(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.provider = source["provider"];
	        this.domain = source["domain"];
	        this.expected = source["expected"];
	        this.actual = source["actual"];
	        this.verdict = source["verdict"];
	        this.count = source["count"];
	    }
	}
	export class TrafficRecord {
	    id: string;
	    time: string;
	    revision: number;
	    provider: string;
	    domain: string;
	    destination: string;
	    network: string;
	    inbound: string;
	    expected: string;
	    actual: string;
	    verdict: string;
	
	    static createFrom(source: any = {}) {
	        return new TrafficRecord(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.time = source["time"];
	        this.revision = source["revision"];
	        this.provider = source["provider"];
	        this.domain = source["domain"];
	        this.destination = source["destination"];
	        this.network = source["network"];
	        this.inbound = source["inbound"];
	        this.expected = source["expected"];
	        this.actual = source["actual"];
	        this.verdict = source["verdict"];
	    }
	}
	export class TrafficPage {
	    records: TrafficRecord[];
	    groups: TrafficGroup[];
	    total: number;
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new TrafficPage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.records = this.convertValues(source["records"], TrafficRecord);
	        this.groups = this.convertValues(source["groups"], TrafficGroup);
	        this.total = source["total"];
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class TrafficQuery {
	    search: string;
	    verdict: string;
	    provider: string;
	    exit: string;
	    since: string;
	    until: string;
	    offset: number;
	
	    static createFrom(source: any = {}) {
	        return new TrafficQuery(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.search = source["search"];
	        this.verdict = source["verdict"];
	        this.provider = source["provider"];
	        this.exit = source["exit"];
	        this.since = source["since"];
	        this.until = source["until"];
	        this.offset = source["offset"];
	    }
	}

}

export namespace session {
	
	export class SessionInfo {
	    id: string;
	    appType: string;
	    provider: string;
	    preset: string;
	    model: string;
	    mode: string;
	    workDir: string;
	    status: string;
	    pid: number;
	    startedAt: string;
	    duration: string;
	    title: string;
	    claudeSessionId: string;
	
	    static createFrom(source: any = {}) {
	        return new SessionInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.appType = source["appType"];
	        this.provider = source["provider"];
	        this.preset = source["preset"];
	        this.model = source["model"];
	        this.mode = source["mode"];
	        this.workDir = source["workDir"];
	        this.status = source["status"];
	        this.pid = source["pid"];
	        this.startedAt = source["startedAt"];
	        this.duration = source["duration"];
	        this.title = source["title"];
	        this.claudeSessionId = source["claudeSessionId"];
	    }
	}

}

export namespace settings {
	
	export class SystemProxySettings {
	    host: string;
	    port: number;
	
	    static createFrom(source: any = {}) {
	        return new SystemProxySettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.host = source["host"];
	        this.port = source["port"];
	    }
	}
	export class SkinSettings {
	    enabled: boolean;
	    imageId: string;
	    dim: number;
	    blur: number;
	    opacity: number;
	    textBoost: number;
	
	    static createFrom(source: any = {}) {
	        return new SkinSettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.enabled = source["enabled"];
	        this.imageId = source["imageId"];
	        this.dim = source["dim"];
	        this.blur = source["blur"];
	        this.opacity = source["opacity"];
	        this.textBoost = source["textBoost"];
	    }
	}
	export class RemoteLaunchDefaultV1 {
	    providerRef?: string;
	    presetRef?: string;
	    modelRef?: string;
	    shellRef?: string;
	
	    static createFrom(source: any = {}) {
	        return new RemoteLaunchDefaultV1(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.providerRef = source["providerRef"];
	        this.presetRef = source["presetRef"];
	        this.modelRef = source["modelRef"];
	        this.shellRef = source["shellRef"];
	    }
	}
	export class TerminalSettings {
	    scrollback: number;
	
	    static createFrom(source: any = {}) {
	        return new TerminalSettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.scrollback = source["scrollback"];
	    }
	}
	export class WorkDirEntry {
	    path: string;
	    label: string;
	
	    static createFrom(source: any = {}) {
	        return new WorkDirEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.label = source["label"];
	    }
	}
	export class ShellEntry {
	    path: string;
	    label: string;
	
	    static createFrom(source: any = {}) {
	        return new ShellEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.label = source["label"];
	    }
	}
	export class DashboardDefaults {
	    provider: string;
	    preset: string;
	    openCodeProvider: string;
	    openCodePreset: string;
	    openCodePresetKey: string;
	    mode: string;
	    shell: string;
	    claudeMode: string;
	    claudeShell: string;
	    openCodeMode: string;
	    openCodeShell: string;
	    codexMode: string;
	    codexShell: string;
	    piMode: string;
	    piShell: string;
	    ompMode: string;
	    ompShell: string;
	
	    static createFrom(source: any = {}) {
	        return new DashboardDefaults(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.provider = source["provider"];
	        this.preset = source["preset"];
	        this.openCodeProvider = source["openCodeProvider"];
	        this.openCodePreset = source["openCodePreset"];
	        this.openCodePresetKey = source["openCodePresetKey"];
	        this.mode = source["mode"];
	        this.shell = source["shell"];
	        this.claudeMode = source["claudeMode"];
	        this.claudeShell = source["claudeShell"];
	        this.openCodeMode = source["openCodeMode"];
	        this.openCodeShell = source["openCodeShell"];
	        this.codexMode = source["codexMode"];
	        this.codexShell = source["codexShell"];
	        this.piMode = source["piMode"];
	        this.piShell = source["piShell"];
	        this.ompMode = source["ompMode"];
	        this.ompShell = source["ompShell"];
	    }
	}
	export class AppSettings {
	    dashboard: DashboardDefaults;
	    shellPaths: ShellEntry[];
	    savedWorkDirs: WorkDirEntry[];
	    terminal: TerminalSettings;
	    remoteHost: string;
	    remotePort: number;
	    remoteEnabled: boolean;
	    remoteSecurityVersion?: number;
	    remoteLaunchDefaultsV1?: Record<string, RemoteLaunchDefaultV1>;
	    mobileWebRoot: string;
	    githubToken: string;
	    commitSummaryPreset?: string;
	    skin: SkinSettings;
	    webPlaneSkin?: string;
	    systemProxy: SystemProxySettings;
	    agentCLIEnabled?: boolean;
	    claudeWebUIEnabled?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new AppSettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dashboard = this.convertValues(source["dashboard"], DashboardDefaults);
	        this.shellPaths = this.convertValues(source["shellPaths"], ShellEntry);
	        this.savedWorkDirs = this.convertValues(source["savedWorkDirs"], WorkDirEntry);
	        this.terminal = this.convertValues(source["terminal"], TerminalSettings);
	        this.remoteHost = source["remoteHost"];
	        this.remotePort = source["remotePort"];
	        this.remoteEnabled = source["remoteEnabled"];
	        this.remoteSecurityVersion = source["remoteSecurityVersion"];
	        this.remoteLaunchDefaultsV1 = this.convertValues(source["remoteLaunchDefaultsV1"], RemoteLaunchDefaultV1, true);
	        this.mobileWebRoot = source["mobileWebRoot"];
	        this.githubToken = source["githubToken"];
	        this.commitSummaryPreset = source["commitSummaryPreset"];
	        this.skin = this.convertValues(source["skin"], SkinSettings);
	        this.webPlaneSkin = source["webPlaneSkin"];
	        this.systemProxy = this.convertValues(source["systemProxy"], SystemProxySettings);
	        this.agentCLIEnabled = source["agentCLIEnabled"];
	        this.claudeWebUIEnabled = source["claudeWebUIEnabled"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	
	
	
	

}

export namespace sharedmarket {
	
	export class DeployReport {
	    marketplace: string;
	    plugin: string;
	    deployed: string[];
	    skipped: string[];
	    targetRoot: string;
	
	    static createFrom(source: any = {}) {
	        return new DeployReport(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.marketplace = source["marketplace"];
	        this.plugin = source["plugin"];
	        this.deployed = source["deployed"];
	        this.skipped = source["skipped"];
	        this.targetRoot = source["targetRoot"];
	    }
	}
	export class Plugin {
	    name: string;
	    version?: string;
	    description?: string;
	    author?: string;
	    skills: string[];
	    deployedSkills: string[];
	    externalSource?: boolean;
	    updatable: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Plugin(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.version = source["version"];
	        this.description = source["description"];
	        this.author = source["author"];
	        this.skills = source["skills"];
	        this.deployedSkills = source["deployedSkills"];
	        this.externalSource = source["externalSource"];
	        this.updatable = source["updatable"];
	    }
	}
	export class Marketplace {
	    name: string;
	    source: string;
	    clonePath: string;
	    description: string;
	    addedAt: string;
	    lastUpdated: string;
	    pluginCount: number;
	    plugins: Plugin[];
	    missing?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Marketplace(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.source = source["source"];
	        this.clonePath = source["clonePath"];
	        this.description = source["description"];
	        this.addedAt = source["addedAt"];
	        this.lastUpdated = source["lastUpdated"];
	        this.pluginCount = source["pluginCount"];
	        this.plugins = this.convertValues(source["plugins"], Plugin);
	        this.missing = source["missing"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class PluginUpdateReport {
	    plugin: Plugin;
	    updatedSkills: string[];
	    retainedSkills: string[];

	    static createFrom(source: any = {}) {
	        return new PluginUpdateReport(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.plugin = this.convertValues(source["plugin"], Plugin);
	        this.updatedSkills = source["updatedSkills"];
	        this.retainedSkills = source["retainedSkills"];
	    }

		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SkillOrigin {
	    skill: string;
	    marketplace: string;
	    plugin: string;
	    deployedAt: string;
	    enabled: boolean;
	    path: string;
	
	    static createFrom(source: any = {}) {
	        return new SkillOrigin(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.skill = source["skill"];
	        this.marketplace = source["marketplace"];
	        this.plugin = source["plugin"];
	        this.deployedAt = source["deployedAt"];
	        this.enabled = source["enabled"];
	        this.path = source["path"];
	    }
	}
	export class UninstallReport {
	    marketplace: string;
	    plugin: string;
	    removed: string[];
	
	    static createFrom(source: any = {}) {
	        return new UninstallReport(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.marketplace = source["marketplace"];
	        this.plugin = source["plugin"];
	        this.removed = source["removed"];
	    }
	}

}

export namespace sharedmcp {
	
	export class EngineCell {
	    status: string;
	    selected: boolean;
	    reason?: string;
	
	    static createFrom(source: any = {}) {
	        return new EngineCell(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.status = source["status"];
	        this.selected = source["selected"];
	        this.reason = source["reason"];
	    }
	}
	export class EngineMeta {
	    id: string;
	    name: string;
	    support: string;
	    detail?: string;
	    targetPath?: string;
	    managedCount: number;
	
	    static createFrom(source: any = {}) {
	        return new EngineMeta(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.support = source["support"];
	        this.detail = source["detail"];
	        this.targetPath = source["targetPath"];
	        this.managedCount = source["managedCount"];
	    }
	}
	export class SharedMcpEntry {
	    name: string;
	    type: string;
	    command?: string;
	    args?: string[];
	    env?: Record<string, string>;
	    url?: string;
	    headers?: Record<string, string>;
	    description?: string;
	    unknownKeys?: string[];
	
	    static createFrom(source: any = {}) {
	        return new SharedMcpEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.type = source["type"];
	        this.command = source["command"];
	        this.args = source["args"];
	        this.env = source["env"];
	        this.url = source["url"];
	        this.headers = source["headers"];
	        this.description = source["description"];
	        this.unknownKeys = source["unknownKeys"];
	    }
	}
	export class EntryOverview {
	    entry: SharedMcpEntry;
	    nameDistributable: boolean;
	    engines: Record<string, EngineCell>;
	
	    static createFrom(source: any = {}) {
	        return new EntryOverview(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.entry = this.convertValues(source["entry"], SharedMcpEntry);
	        this.nameDistributable = source["nameDistributable"];
	        this.engines = this.convertValues(source["engines"], EngineCell, true);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ImportPreviewEntry {
	    name: string;
	    type: string;
	    status: string;
	    note?: string;
	
	    static createFrom(source: any = {}) {
	        return new ImportPreviewEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.type = source["type"];
	        this.status = source["status"];
	        this.note = source["note"];
	    }
	}
	export class ImportSkipped {
	    name: string;
	    reason: string;
	
	    static createFrom(source: any = {}) {
	        return new ImportSkipped(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.reason = source["reason"];
	    }
	}

}

export namespace sharedskills {
	
	export class Skill {
	    name: string;
	    displayName: string;
	    description: string;
	    version: string;
	    author: string;
	    enabled: boolean;
	    path: string;
	    hasSkillMd: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Skill(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.displayName = source["displayName"];
	        this.description = source["description"];
	        this.version = source["version"];
	        this.author = source["author"];
	        this.enabled = source["enabled"];
	        this.path = source["path"];
	        this.hasSkillMd = source["hasSkillMd"];
	    }
	}

}

export namespace skins {
	
	export class Skin {
	    id: string;
	    fileName: string;
	    url: string;
	    bytes: number;
	    width: number;
	    height: number;
	    importedAt: string;
	
	    static createFrom(source: any = {}) {
	        return new Skin(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.fileName = source["fileName"];
	        this.url = source["url"];
	        this.bytes = source["bytes"];
	        this.width = source["width"];
	        this.height = source["height"];
	        this.importedAt = source["importedAt"];
	    }
	}

}

export namespace updater {
	
	export class UpdateInfo {
	    hasUpdate: boolean;
	    currentVersion: string;
	    latestVersion: string;
	    releaseNotes: string;
	    publishedAt: string;
	    downloadURL: string;
	    releaseURL: string;
	    assetName: string;
	    assetURL: string;
	    assetSize: number;
	    updateAction: string;
	
	    static createFrom(source: any = {}) {
	        return new UpdateInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.hasUpdate = source["hasUpdate"];
	        this.currentVersion = source["currentVersion"];
	        this.latestVersion = source["latestVersion"];
	        this.releaseNotes = source["releaseNotes"];
	        this.publishedAt = source["publishedAt"];
	        this.downloadURL = source["downloadURL"];
	        this.releaseURL = source["releaseURL"];
	        this.assetName = source["assetName"];
	        this.assetURL = source["assetURL"];
	        this.assetSize = source["assetSize"];
	        this.updateAction = source["updateAction"];
	    }
	}

}

export namespace usage {
	
	export class DailyTrendPoint {
	    day: string;
	    totalCostUSD: number;
	    costByCurrency: Record<string, number>;
	    inputTokens: number;
	    outputTokens: number;
	    requests: number;
	
	    static createFrom(source: any = {}) {
	        return new DailyTrendPoint(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.day = source["day"];
	        this.totalCostUSD = source["totalCostUSD"];
	        this.costByCurrency = source["costByCurrency"];
	        this.inputTokens = source["inputTokens"];
	        this.outputTokens = source["outputTokens"];
	        this.requests = source["requests"];
	    }
	}
	export class LogFilter {
	    startDate: string;
	    endDate: string;
	    appType: string;
	    source: string;
	    provider: string;
	    model: string;
	    page: number;
	    pageSize: number;
	
	    static createFrom(source: any = {}) {
	        return new LogFilter(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.startDate = source["startDate"];
	        this.endDate = source["endDate"];
	        this.appType = source["appType"];
	        this.source = source["source"];
	        this.provider = source["provider"];
	        this.model = source["model"];
	        this.page = source["page"];
	        this.pageSize = source["pageSize"];
	    }
	}
	export class ModelDailyTrendPoint {
	    day: string;
	    normalizedModel: string;
	    displayName: string;
	    provider: string;
	    currencyCode: string;
	    inputTokens: number;
	    outputTokens: number;
	    cacheRead: number;
	    cacheCreation: number;
	    billableInput: number;
	    totalTokens: number;
	    cacheAdjustedTokens: number;
	    totalCost: number;
	    totalCostUSD: number;
	
	    static createFrom(source: any = {}) {
	        return new ModelDailyTrendPoint(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.day = source["day"];
	        this.normalizedModel = source["normalizedModel"];
	        this.displayName = source["displayName"];
	        this.provider = source["provider"];
	        this.currencyCode = source["currencyCode"];
	        this.inputTokens = source["inputTokens"];
	        this.outputTokens = source["outputTokens"];
	        this.cacheRead = source["cacheRead"];
	        this.cacheCreation = source["cacheCreation"];
	        this.billableInput = source["billableInput"];
	        this.totalTokens = source["totalTokens"];
	        this.cacheAdjustedTokens = source["cacheAdjustedTokens"];
	        this.totalCost = source["totalCost"];
	        this.totalCostUSD = source["totalCostUSD"];
	    }
	}
	export class ModelPricing {
	    id: string;
	    modelPattern: string;
	    displayName: string;
	    provider: string;
	    currencyCode: string;
	    inputPerMillion: number;
	    outputPerMillion: number;
	    cacheReadPerMillion: number;
	    cacheCreationPerMillion: number;
	    isBuiltin: boolean;
	    notes?: string;
	    // Go type: time
	    updatedAt: any;
	
	    static createFrom(source: any = {}) {
	        return new ModelPricing(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.modelPattern = source["modelPattern"];
	        this.displayName = source["displayName"];
	        this.provider = source["provider"];
	        this.currencyCode = source["currencyCode"];
	        this.inputPerMillion = source["inputPerMillion"];
	        this.outputPerMillion = source["outputPerMillion"];
	        this.cacheReadPerMillion = source["cacheReadPerMillion"];
	        this.cacheCreationPerMillion = source["cacheCreationPerMillion"];
	        this.isBuiltin = source["isBuiltin"];
	        this.notes = source["notes"];
	        this.updatedAt = this.convertValues(source["updatedAt"], null);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ModelStat {
	    normalizedModel: string;
	    displayName: string;
	    provider: string;
	    currencyCode: string;
	    appType: string;
	    requests: number;
	    inputTokens: number;
	    outputTokens: number;
	    cacheRead: number;
	    cacheCreation: number;
	    billableInput: number;
	    totalTokens: number;
	    cacheHitRate: number;
	    cacheAdjustedTokens: number;
	    inputCost: number;
	    outputCost: number;
	    cacheReadCost: number;
	    cacheCreationCost: number;
	    totalCost: number;
	    cacheReadEstimatedCost: number;
	    cacheHitSavings: number;
	    hasPrice: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ModelStat(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.normalizedModel = source["normalizedModel"];
	        this.displayName = source["displayName"];
	        this.provider = source["provider"];
	        this.currencyCode = source["currencyCode"];
	        this.appType = source["appType"];
	        this.requests = source["requests"];
	        this.inputTokens = source["inputTokens"];
	        this.outputTokens = source["outputTokens"];
	        this.cacheRead = source["cacheRead"];
	        this.cacheCreation = source["cacheCreation"];
	        this.billableInput = source["billableInput"];
	        this.totalTokens = source["totalTokens"];
	        this.cacheHitRate = source["cacheHitRate"];
	        this.cacheAdjustedTokens = source["cacheAdjustedTokens"];
	        this.inputCost = source["inputCost"];
	        this.outputCost = source["outputCost"];
	        this.cacheReadCost = source["cacheReadCost"];
	        this.cacheCreationCost = source["cacheCreationCost"];
	        this.totalCost = source["totalCost"];
	        this.cacheReadEstimatedCost = source["cacheReadEstimatedCost"];
	        this.cacheHitSavings = source["cacheHitSavings"];
	        this.hasPrice = source["hasPrice"];
	    }
	}
	export class PricingService {
	
	
	    static createFrom(source: any = {}) {
	        return new PricingService(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	
	    }
	}
	export class ProviderStat {
	    provider: string;
	    requests: number;
	    totalCostUSD: number;
	    costByCurrency: Record<string, number>;
	    totalTokens: number;
	    modelCount: number;
	
	    static createFrom(source: any = {}) {
	        return new ProviderStat(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.provider = source["provider"];
	        this.requests = source["requests"];
	        this.totalCostUSD = source["totalCostUSD"];
	        this.costByCurrency = source["costByCurrency"];
	        this.totalTokens = source["totalTokens"];
	        this.modelCount = source["modelCount"];
	    }
	}
	export class StatFilter {
	    startDate: string;
	    endDate: string;
	    appType: string;
	    source: string;
	    provider: string;
	
	    static createFrom(source: any = {}) {
	        return new StatFilter(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.startDate = source["startDate"];
	        this.endDate = source["endDate"];
	        this.appType = source["appType"];
	        this.source = source["source"];
	        this.provider = source["provider"];
	    }
	}
	export class SummaryDateRange {
	    start: string;
	    end: string;
	
	    static createFrom(source: any = {}) {
	        return new SummaryDateRange(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.start = source["start"];
	        this.end = source["end"];
	    }
	}
	export class Summary {
	    totalRequests: number;
	    totalTokens: number;
	    totalInputTokens: number;
	    totalOutputTokens: number;
	    totalCacheRead: number;
	    totalCacheCreation: number;
	    totalBillableInput: number;
	    totalCostByCurrency: Record<string, number>;
	    totalCostUSD: number;
	    dateRange: SummaryDateRange;
	
	    static createFrom(source: any = {}) {
	        return new Summary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.totalRequests = source["totalRequests"];
	        this.totalTokens = source["totalTokens"];
	        this.totalInputTokens = source["totalInputTokens"];
	        this.totalOutputTokens = source["totalOutputTokens"];
	        this.totalCacheRead = source["totalCacheRead"];
	        this.totalCacheCreation = source["totalCacheCreation"];
	        this.totalBillableInput = source["totalBillableInput"];
	        this.totalCostByCurrency = source["totalCostByCurrency"];
	        this.totalCostUSD = source["totalCostUSD"];
	        this.dateRange = this.convertValues(source["dateRange"], SummaryDateRange);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class SummaryFilter {
	    startDate: string;
	    endDate: string;
	    appType: string;
	    source: string;
	    provider: string;
	
	    static createFrom(source: any = {}) {
	        return new SummaryFilter(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.startDate = source["startDate"];
	        this.endDate = source["endDate"];
	        this.appType = source["appType"];
	        this.source = source["source"];
	        this.provider = source["provider"];
	    }
	}
	export class SyncResult {
	    // Go type: time
	    startedAt: any;
	    // Go type: time
	    finishedAt: any;
	    duration: string;
	    recordsAdded: number;
	    processedCount: number;
	    filesScanned: number;
	    errors: string[];
	
	    static createFrom(source: any = {}) {
	        return new SyncResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.startedAt = this.convertValues(source["startedAt"], null);
	        this.finishedAt = this.convertValues(source["finishedAt"], null);
	        this.duration = source["duration"];
	        this.recordsAdded = source["recordsAdded"];
	        this.processedCount = source["processedCount"];
	        this.filesScanned = source["filesScanned"];
	        this.errors = source["errors"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SyncState {
	    sourceType: string;
	    sourceKey: string;
	    appType: string;
	    lastMTime: number;
	    lastLineOffset: number;
	    lastTimeUpdated: number;
	    lastProvider?: string;
	    lastModel?: string;
	    lastSessionId?: string;
	    lastProjectDir?: string;
	    // Go type: time
	    lastSyncedAt: any;
	    lastError?: string;
	    recordsAdded: number;
	
	    static createFrom(source: any = {}) {
	        return new SyncState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.sourceType = source["sourceType"];
	        this.sourceKey = source["sourceKey"];
	        this.appType = source["appType"];
	        this.lastMTime = source["lastMTime"];
	        this.lastLineOffset = source["lastLineOffset"];
	        this.lastTimeUpdated = source["lastTimeUpdated"];
	        this.lastProvider = source["lastProvider"];
	        this.lastModel = source["lastModel"];
	        this.lastSessionId = source["lastSessionId"];
	        this.lastProjectDir = source["lastProjectDir"];
	        this.lastSyncedAt = this.convertValues(source["lastSyncedAt"], null);
	        this.lastError = source["lastError"];
	        this.recordsAdded = source["recordsAdded"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class TrendFilter {
	    startDate: string;
	    endDate: string;
	    appType: string;
	    source: string;
	    provider: string;
	    granularity: string;
	    days: number;
	
	    static createFrom(source: any = {}) {
	        return new TrendFilter(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.startDate = source["startDate"];
	        this.endDate = source["endDate"];
	        this.appType = source["appType"];
	        this.source = source["source"];
	        this.provider = source["provider"];
	        this.granularity = source["granularity"];
	        this.days = source["days"];
	    }
	}
	export class UnknownModel {
	    normalizedModel: string;
	    sampleRaw: string;
	    requests: number;
	    lastSeen: string;
	
	    static createFrom(source: any = {}) {
	        return new UnknownModel(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.normalizedModel = source["normalizedModel"];
	        this.sampleRaw = source["sampleRaw"];
	        this.requests = source["requests"];
	        this.lastSeen = source["lastSeen"];
	    }
	}
	export class UsageEvent {
	    AppType: string;
	    Source: string;
	    Provider: string;
	    Model: string;
	    SessionID: string;
	    ProjectDir: string;
	    Preset: string;
	    InputTokens: number;
	    OutputTokens: number;
	    CacheReadInputTokens: number;
	    CacheCreationInputTokens: number;
	    // Go type: time
	    OccurredAt: any;
	    DedupKey: string;
	    CostProvided: boolean;
	    NativeCost: number;
	    CurrencyCode: string;
	
	    static createFrom(source: any = {}) {
	        return new UsageEvent(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.AppType = source["AppType"];
	        this.Source = source["Source"];
	        this.Provider = source["Provider"];
	        this.Model = source["Model"];
	        this.SessionID = source["SessionID"];
	        this.ProjectDir = source["ProjectDir"];
	        this.Preset = source["Preset"];
	        this.InputTokens = source["InputTokens"];
	        this.OutputTokens = source["OutputTokens"];
	        this.CacheReadInputTokens = source["CacheReadInputTokens"];
	        this.CacheCreationInputTokens = source["CacheCreationInputTokens"];
	        this.OccurredAt = this.convertValues(source["OccurredAt"], null);
	        this.DedupKey = source["DedupKey"];
	        this.CostProvided = source["CostProvided"];
	        this.NativeCost = source["NativeCost"];
	        this.CurrencyCode = source["CurrencyCode"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class UsageRecord {
	    dedupKey: string;
	    appType: string;
	    source: string;
	    provider: string;
	    model: string;
	    normalizedModel: string;
	    sessionId: string;
	    projectDir: string;
	    preset?: string;
	    inputTokens: number;
	    outputTokens: number;
	    cacheReadInputTokens: number;
	    cacheCreationInputTokens: number;
	    billableInputTokens: number;
	    inputCost: number;
	    outputCost: number;
	    cacheReadCost: number;
	    cacheCreationCost: number;
	    totalCost: number;
	    currencyCode: string;
	    costProvided: boolean;
	    // Go type: time
	    occurredAt: any;
	    // Go type: time
	    recordedAt: any;
	
	    static createFrom(source: any = {}) {
	        return new UsageRecord(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dedupKey = source["dedupKey"];
	        this.appType = source["appType"];
	        this.source = source["source"];
	        this.provider = source["provider"];
	        this.model = source["model"];
	        this.normalizedModel = source["normalizedModel"];
	        this.sessionId = source["sessionId"];
	        this.projectDir = source["projectDir"];
	        this.preset = source["preset"];
	        this.inputTokens = source["inputTokens"];
	        this.outputTokens = source["outputTokens"];
	        this.cacheReadInputTokens = source["cacheReadInputTokens"];
	        this.cacheCreationInputTokens = source["cacheCreationInputTokens"];
	        this.billableInputTokens = source["billableInputTokens"];
	        this.inputCost = source["inputCost"];
	        this.outputCost = source["outputCost"];
	        this.cacheReadCost = source["cacheReadCost"];
	        this.cacheCreationCost = source["cacheCreationCost"];
	        this.totalCost = source["totalCost"];
	        this.currencyCode = source["currencyCode"];
	        this.costProvided = source["costProvided"];
	        this.occurredAt = this.convertValues(source["occurredAt"], null);
	        this.recordedAt = this.convertValues(source["recordedAt"], null);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace webui {
	
	export class Status {
	    state: string;
	    url?: string;
	    port?: number;
	
	    static createFrom(source: any = {}) {
	        return new Status(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.state = source["state"];
	        this.url = source["url"];
	        this.port = source["port"];
	    }
	}

}

export namespace wslsetup {
	
	export class InstallResult {
	    tool: string;
	    package: string;
	    distro: string;
	    nodeInstalled: boolean;
	    alreadyOK: boolean;
	    success: boolean;
	    version: string;
	    message: string;
	    error: string;
	    log: string;
	
	    static createFrom(source: any = {}) {
	        return new InstallResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.tool = source["tool"];
	        this.package = source["package"];
	        this.distro = source["distro"];
	        this.nodeInstalled = source["nodeInstalled"];
	        this.alreadyOK = source["alreadyOK"];
	        this.success = source["success"];
	        this.version = source["version"];
	        this.message = source["message"];
	        this.error = source["error"];
	        this.log = source["log"];
	    }
	}
	export class ToolStatus {
	    tool: string;
	    package: string;
	    installed: boolean;
	    version: string;
	    executablePath: string;
	
	    static createFrom(source: any = {}) {
	        return new ToolStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.tool = source["tool"];
	        this.package = source["package"];
	        this.installed = source["installed"];
	        this.version = source["version"];
	        this.executablePath = source["executablePath"];
	    }
	}
	export class Status {
	    available: boolean;
	    distro: string;
	    distroWSLVersion: number;
	    nodeVersion: string;
	    tools: ToolStatus[];
	    reason: string;
	
	    static createFrom(source: any = {}) {
	        return new Status(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.available = source["available"];
	        this.distro = source["distro"];
	        this.distroWSLVersion = source["distroWSLVersion"];
	        this.nodeVersion = source["nodeVersion"];
	        this.tools = this.convertValues(source["tools"], ToolStatus);
	        this.reason = source["reason"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace wslsupply {
	
	export class PluginRegistrationSummary {
	    managed: number;
	    installed: number;
	    failed: number;
	    frozen: number;
	    missing: number;
	    pendingOps: number;
	    lastOpAt?: string;
	
	    static createFrom(source: any = {}) {
	        return new PluginRegistrationSummary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.managed = source["managed"];
	        this.installed = source["installed"];
	        this.failed = source["failed"];
	        this.frozen = source["frozen"];
	        this.missing = source["missing"];
	        this.pendingOps = source["pendingOps"];
	        this.lastOpAt = source["lastOpAt"];
	    }
	}
	export class WSLPluginItem {
	    source: string;
	    identity: string;
	    sourceType: string;
	    name?: string;
	    version?: string;
	    commit?: string;
	    managed: boolean;
	    state: string;
	    detail?: string;
	    entityPresent: boolean;
	    settingsPresent: boolean;
	    entityPath?: string;
	    pinnedRef?: string;
	    refKind?: string;
	    frozen?: boolean;
	    frozenReason?: string;
	    lastOp?: string;
	    lastErrorCode?: string;
	
	    static createFrom(source: any = {}) {
	        return new WSLPluginItem(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.source = source["source"];
	        this.identity = source["identity"];
	        this.sourceType = source["sourceType"];
	        this.name = source["name"];
	        this.version = source["version"];
	        this.commit = source["commit"];
	        this.managed = source["managed"];
	        this.state = source["state"];
	        this.detail = source["detail"];
	        this.entityPresent = source["entityPresent"];
	        this.settingsPresent = source["settingsPresent"];
	        this.entityPath = source["entityPath"];
	        this.pinnedRef = source["pinnedRef"];
	        this.refKind = source["refKind"];
	        this.frozen = source["frozen"];
	        this.frozenReason = source["frozenReason"];
	        this.lastOp = source["lastOp"];
	        this.lastErrorCode = source["lastErrorCode"];
	    }
	}
	export class WSLPluginSnapshot {
	    distro: string;
	    available: boolean;
	    reason?: string;
	    checked: boolean;
	    checkedAt?: string;
	    piResolve?: string;
	    items: WSLPluginItem[];
	    managed: number;
	    installed: number;
	    mismatched: number;
	    local: number;
	
	    static createFrom(source: any = {}) {
	        return new WSLPluginSnapshot(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.distro = source["distro"];
	        this.available = source["available"];
	        this.reason = source["reason"];
	        this.checked = source["checked"];
	        this.checkedAt = source["checkedAt"];
	        this.piResolve = source["piResolve"];
	        this.items = this.convertValues(source["items"], WSLPluginItem);
	        this.managed = source["managed"];
	        this.installed = source["installed"];
	        this.mismatched = source["mismatched"];
	        this.local = source["local"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

