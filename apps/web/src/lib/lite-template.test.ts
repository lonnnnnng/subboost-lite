import { describe, expect, it } from "vitest";
import yaml from "js-yaml";
import { generateClashYaml } from "@subboost/core/generator";
import type { ClashConfig } from "@subboost/core/types/config";
import type { ParsedNode } from "@subboost/core/types/node";
import { createBuiltinTemplate, parseLiteTemplate } from "./lite-template";

function node(name: string, server: string): ParsedNode {
  return { name, type: "ss", server, port: 8388, cipher: "aes-128-gcm", password: "test-password" };
}

function exportConfig(template: ReturnType<typeof createBuiltinTemplate>, nodes = [
  node("备用节点", "backup.example.com"),
  node("余额 | 10GB", "info.example.com"),
  node("优先节点", "primary.example.com"),
]): ClashConfig {
  return yaml.load(generateClashYaml({
    nodes,
    template: template.baseTemplate,
    userConfig: {
      enabledGroups: template.enabledModules,
      enabledRules: template.enabledModules,
      testUrl: template.testUrl,
      testInterval: template.testInterval,
      testTolerance: template.testTolerance,
      testLazy: template.testLazy,
      customRules: template.customRules,
      ruleOrder: template.ruleOrder,
    },
    customRuleSets: template.customRuleSets,
    builtinRuleEdits: template.builtinRuleEdits,
    customProxyGroups: template.customProxyGroups.map((group) => ({
      ...group,
      name: group.emoji && !group.name.startsWith(group.emoji) ? `${group.emoji} ${group.name}` : group.name,
    })),
    proxyGroupAdvanced: template.proxyGroupAdvanced,
  })) as ClashConfig;
}

describe("内置规则模板", () => {
  it.each(["minimal", "standard", "full"] as const)("%s 模板生成自动选择参数与兼容的规则集", (type) => {
    const template = parseLiteTemplate(JSON.parse(JSON.stringify(createBuiltinTemplate(type))));
    template.testUrl = "https://probe.example.com/204";
    template.testInterval = 120;
    template.testTolerance = 90;
    template.testLazy = true;
    const config = exportConfig(template);
    const groups = config["proxy-groups"] ?? [];
    const group = (name: string) => groups.find((item) => item.name === name);

    expect(groups.slice(0, 2).map((item) => item.name)).toEqual(["🚀 节点选择", "⚡ 自动选择"]);
    expect(group("🛟 故障转移")).toBeUndefined();
    expect(group("🚀 节点选择")?.proxies?.slice(0, 2)).toEqual(["⚡ 自动选择", "DIRECT"]);
    expect(group("⚡ 自动选择")).toMatchObject({
      type: "url-test",
      url: template.testUrl,
      interval: 120,
      tolerance: 90,
      lazy: true,
    });
    expect(group("🐟 漏网之鱼")?.proxies?.[0]).toBe("🚀 节点选择");
    expect(group("🔒 国内服务")?.proxies?.[0]).toBe("DIRECT");
    expect(group("🏠 私有网络")?.proxies?.[0]).toBe("DIRECT");
    expect(group("🛑 广告拦截")?.proxies?.[0]).toBe("REJECT");
    expect(config["allow-lan"]).toBe(false);
    expect(config.rules).toContain("RULE-SET,cn-ip,🔒 国内服务,no-resolve");
    expect(config.rules?.at(-1)).toBe("MATCH,🐟 漏网之鱼");
    expect(Object.keys(config["rule-providers"] ?? {}).length).toBeGreaterThan(0);
    expect(Object.values(config["rule-providers"] ?? {}).every((provider) =>
      provider.format === "mrs" && (provider.behavior === "domain" || provider.behavior === "ipcidr")
    )).toBe(true);
  });

  it("给旧版自定义模板补齐自动选择选项并默认关闭局域网访问", () => {
    const oldTemplate = { ...createBuiltinTemplate("minimal") } as Record<string, unknown>;
    delete oldTemplate.testTolerance;
    delete oldTemplate.testLazy;
    delete oldTemplate.allowLan;

    const template = parseLiteTemplate(oldTemplate);

    expect(template.testTolerance).toBe(50);
    expect(template.testLazy).toBe(false);
    expect(template.allowLan).toBe(false);
  });

  it("拒绝超量模板规则和超大基础 YAML", () => {
    const tooManyRules = createBuiltinTemplate("minimal");
    tooManyRules.customRules = Array.from({ length: 10_001 }, (_, index) => ({
      id: `rule-${index}`,
      type: "DOMAIN" as const,
      value: `site-${index}.example`,
      target: "DIRECT" as const,
    }));
    expect(() => parseLiteTemplate(tooManyRules)).toThrow("自定义规则超过 10000 条限制");

    const oversizedBase = { ...createBuiltinTemplate("minimal"), baseConfigYaml: "x".repeat(10 * 1024 * 1024 + 1) };
    expect(() => parseLiteTemplate(oversizedBase)).toThrow("基础配置 YAML 超过 10 MiB 限制");
  });

  it("导入旧模板时移除已退役的内置故障转移模块", () => {
    const original = createBuiltinTemplate("standard");
    original.enabledModules.splice(2, 0, "fallback");
    const template = parseLiteTemplate(JSON.parse(JSON.stringify(original)));
    const config = exportConfig(template);
    const groups = config["proxy-groups"] ?? [];

    expect(template.enabledModules).not.toContain("fallback");
    expect(groups.some((group) => group.name === "🛟 故障转移")).toBe(false);
    expect(groups.every((group) => !group.proxies?.includes("🛟 故障转移"))).toBe(true);
    expect(groups.find((group) => group.name === "🚀 节点选择")?.proxies?.[0]).toBe("⚡ 自动选择");
  });

  it("模板文件保留自定义规则、混合排序和独立 provider 格式", () => {
    const template = createBuiltinTemplate("minimal");
    template.customRules = [
      { id: "direct-site", type: "DOMAIN-SUFFIX", value: "company.example", target: "DIRECT" },
      { id: "proxy-site", type: "DOMAIN", value: "video.example", target: { kind: "module", id: "select" } },
    ];
    template.customRuleSets = [
      { id: "classical-site", name: "Classical sites", behavior: "classical", format: "yaml", path: "https://rules.example/classical.yaml", target: "DIRECT" },
    ];
    template.ruleOrder = ["custom-rule:proxy-site", "custom-rule-set:classical-site", "custom-rule:direct-site"];
    const imported = parseLiteTemplate(JSON.parse(JSON.stringify(template)));
    const config = exportConfig(imported);
    const generatedRules = config.rules ?? [];

    expect(generatedRules.indexOf("DOMAIN,video.example,🚀 节点选择")).toBeLessThan(generatedRules.indexOf("RULE-SET,classical-site,DIRECT"));
    expect(generatedRules.indexOf("RULE-SET,classical-site,DIRECT")).toBeLessThan(generatedRules.indexOf("DOMAIN-SUFFIX,company.example,DIRECT"));
    expect(config["rule-providers"]?.["classical-site"]).toMatchObject({
      behavior: "classical",
      format: "yaml",
      path: "./ruleset/classical-site.yaml",
    });
  });

  it("自定义代理组的高级筛选写入生成配置并可由规则引用", () => {
    const template = createBuiltinTemplate("minimal");
    template.customProxyGroups = [{
      id: "jp-fast",
      name: "日本低延迟",
      emoji: "🇯🇵",
      groupType: "url-test",
      includeInGroupMembers: true,
      advanced: { includeRegex: "专线", excludeRegex: "过期" },
    }];
    template.customRules = [{
      id: "jp-site",
      type: "DOMAIN-SUFFIX",
      value: "service.example",
      target: { kind: "custom", id: "jp-fast" },
    }];
    const imported = parseLiteTemplate(JSON.parse(JSON.stringify(template)));
    const config = exportConfig(imported, [
      node("日本 专线 01", "jp-1.example.com"),
      node("日本 过期节点", "jp-2.example.com"),
      node("美国 专线 01", "us-1.example.com"),
    ]);
    const group = config["proxy-groups"]?.find((item) => item.name === "🇯🇵 日本低延迟");

    expect(group).toMatchObject({ type: "url-test", proxies: ["日本 专线 01", "美国 专线 01"] });
    expect(group).not.toHaveProperty("filter");
    expect(config.rules).toContain("DOMAIN-SUFFIX,service.example,🇯🇵 日本低延迟");
  });
});
