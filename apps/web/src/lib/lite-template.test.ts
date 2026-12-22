import { describe, expect, it } from "vitest";
import yaml from "js-yaml";
import { generateClashYaml } from "@subboost/core/generator";
import type { ClashConfig } from "@subboost/core/types/config";
import type { ParsedNode } from "@subboost/core/types/node";
import { createBuiltinTemplate, parseLiteTemplate } from "./lite-template";

function node(name: string, server: string): ParsedNode {
  return { name, type: "ss", server, port: 8388, cipher: "aes-128-gcm", password: "test-password" };
}

function exportConfig(template: ReturnType<typeof createBuiltinTemplate>): ClashConfig {
  return yaml.load(generateClashYaml({
    nodes: [
      node("备用节点", "backup.example.com"),
      node("余额 | 10GB", "info.example.com"),
      node("优先节点", "primary.example.com"),
    ],
    template: template.baseTemplate,
    userConfig: {
      enabledGroups: template.enabledModules,
      enabledRules: template.enabledModules,
      testUrl: template.testUrl,
      testInterval: template.testInterval,
      testTolerance: template.testTolerance,
      testLazy: template.testLazy,
    },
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
});
