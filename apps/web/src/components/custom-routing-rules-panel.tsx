"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, FileSearch, Plus, Trash2 } from "lucide-react";
import type { CustomRule, CustomRuleSet, ProxyGroupRuleTarget } from "@subboost/core/types/config";
import { createCustomRuleId, getCustomRuleOrderKey, getCustomRuleSetOrderKey } from "@subboost/core/rules/custom-rule-utils";
import { parseCustomRuleBatchImport } from "@subboost/core/rules/custom-rule-batch-import";
import { CUSTOM_RULE_TYPES } from "@subboost/core/rules/custom-rule-utils";

export type RuleTargetOption = { value: string; label: string };

type RuleSetDetection = {
  name: string;
  path: string;
  format: "mrs" | "yaml" | "text";
  behavior: "domain" | "ipcidr" | "classical";
};

type Props = {
  customRules: CustomRule[];
  customRuleSets: CustomRuleSet[];
  ruleOrder: string[];
  targetOptions: RuleTargetOption[];
  defaultTarget: string;
  onRulesChange: (rules: CustomRule[]) => void;
  onRuleSetsChange: (ruleSets: CustomRuleSet[]) => void;
  onRuleOrderChange: (order: string[]) => void;
};

function targetValue(target: ProxyGroupRuleTarget): string {
  return typeof target === "string" ? target : `${target.kind}:${target.id}`;
}

function targetFromValue(value: string): ProxyGroupRuleTarget {
  const separator = value.indexOf(":");
  const kind = value.slice(0, separator);
  const id = value.slice(separator + 1);
  if (separator > 0 && id && (kind === "module" || kind === "custom")) return { kind, id };
  return value;
}

function formatLabel(format: RuleSetDetection["format"]): string {
  return format === "mrs" ? "MRS" : format.toUpperCase();
}

function ruleOrderKey(type: "rule" | "rule-set", id: string): string {
  return type === "rule" ? getCustomRuleOrderKey(id) : getCustomRuleSetOrderKey(id);
}

export function CustomRoutingRulesPanel({
  customRules,
  customRuleSets,
  ruleOrder,
  targetOptions,
  defaultTarget,
  onRulesChange,
  onRuleSetsChange,
  onRuleOrderChange,
}: Props) {
  const [batchText, setBatchText] = useState("");
  const [batchPreviewOpen, setBatchPreviewOpen] = useState(false);
  const [batchError, setBatchError] = useState("");
  const [ruleSetUrl, setRuleSetUrl] = useState("");
  const [ruleSetName, setRuleSetName] = useState("");
  const [ruleSetTarget, setRuleSetTarget] = useState(defaultTarget);
  const [ruleSetBusy, setRuleSetBusy] = useState(false);
  const [ruleSetError, setRuleSetError] = useState("");
  const [detected, setDetected] = useState<RuleSetDetection | null>(null);

  const orderedItems = useMemo(() => {
    const entries = [
      ...customRules.map((rule) => ({ kind: "rule" as const, id: rule.id, rule })),
      ...customRuleSets.map((ruleSet) => ({ kind: "rule-set" as const, id: ruleSet.id, ruleSet })),
    ];
    const byKey = new Map(entries.map((entry) => [ruleOrderKey(entry.kind, entry.id), entry]));
    const keys = [...ruleOrder.filter((key) => byKey.has(key)), ...[...byKey.keys()].filter((key) => !ruleOrder.includes(key))];
    return keys.map((key) => byKey.get(key)).filter((entry): entry is (typeof entries)[number] => Boolean(entry));
  }, [customRules, customRuleSets, ruleOrder]);

  function updateRule(id: string, patch: Partial<CustomRule>) {
    onRulesChange(customRules.map((rule) => rule.id === id ? { ...rule, ...patch } : rule));
  }

  function removeRule(id: string) {
    onRulesChange(customRules.filter((rule) => rule.id !== id));
    onRuleOrderChange(ruleOrder.filter((key) => key !== getCustomRuleOrderKey(id)));
  }

  function removeRuleSet(id: string) {
    onRuleSetsChange(customRuleSets.filter((ruleSet) => ruleSet.id !== id));
    onRuleOrderChange(ruleOrder.filter((key) => key !== getCustomRuleSetOrderKey(id)));
  }

  function moveRule(key: string, offset: number) {
    const keys = orderedItems.map((entry) => ruleOrderKey(entry.kind, entry.id));
    const from = keys.indexOf(key);
    const to = from + offset;
    if (from < 0 || to < 0 || to >= keys.length) return;
    const [moved] = keys.splice(from, 1);
    keys.splice(to, 0, moved);
    onRuleOrderChange(keys);
  }

  function addRule() {
    onRulesChange([...customRules, {
      id: createCustomRuleId(),
      type: "DOMAIN-SUFFIX",
      value: "",
      target: targetFromValue(defaultTarget),
    }]);
  }

  function previewBatch() {
    try {
      const preview = parseCustomRuleBatchImport({
        text: batchText,
        defaultType: "DOMAIN-SUFFIX",
        defaultTarget,
        defaultNoResolve: false,
        targetOptions: targetOptions.map((item) => item.value),
        existingRules: customRules,
      });
      setBatchPreviewOpen(true);
      setBatchError(preview.canImport ? "" : "没有可导入的规则，请检查目标组和规则格式");
      return preview;
    } catch (error) {
      setBatchError(error instanceof Error ? error.message : "规则内容无法解析");
      setBatchPreviewOpen(true);
      return null;
    }
  }

  function applyBatch() {
    const preview = previewBatch();
    if (!preview?.canImport) return;
    const additions = preview.rules.map((rule) => ({
      ...rule,
      id: createCustomRuleId(),
      target: targetFromValue(typeof rule.target === "string" ? rule.target : targetValue(rule.target)),
    }));
    const known = new Set(customRules.map((rule) => rule.id));
    const next = [...customRules, ...additions.filter((rule) => !known.has(rule.id))];
    onRulesChange(next);
    setBatchText("");
    setBatchPreviewOpen(false);
  }

  async function detectRuleSet() {
    setRuleSetError("");
    setDetected(null);
    setRuleSetBusy(true);
    try {
      const response = await fetch("/api/rule-set/detect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: ruleSetUrl.trim() }),
      });
      const result = await response.json() as { ok?: boolean; error?: string } & Partial<RuleSetDetection>;
      if (!response.ok || !result.ok || !result.path || !result.name || !result.format || !result.behavior) {
        throw new Error(result.error || "规则文件识别失败");
      }
      setDetected({ name: result.name, path: result.path, format: result.format, behavior: result.behavior });
      setRuleSetName((current) => current.trim() || result.name || "");
      setRuleSetError("");
    } catch (error) {
      setRuleSetError(error instanceof Error ? error.message : "规则文件识别失败");
    } finally {
      setRuleSetBusy(false);
    }
  }

  function addDetectedRuleSet() {
    if (!detected) return;
    const baseId = (ruleSetName.trim() || detected.name).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "custom-rules";
    const usedIds = new Set(customRuleSets.map((ruleSet) => ruleSet.id));
    let id = baseId;
    for (let suffix = 2; usedIds.has(id); suffix += 1) id = `${baseId}-${suffix}`;
    onRuleSetsChange([...customRuleSets, {
      id,
      name: ruleSetName.trim() || detected.name,
      path: detected.path,
      format: detected.format,
      behavior: detected.behavior,
      target: targetFromValue(ruleSetTarget),
    }]);
    setRuleSetUrl("");
    setRuleSetName("");
    setDetected(null);
  }

  const batchPreview = batchPreviewOpen ? (() => {
    try {
      return parseCustomRuleBatchImport({
        text: batchText,
        defaultType: "DOMAIN-SUFFIX",
        defaultTarget,
        defaultNoResolve: false,
        targetOptions: targetOptions.map((item) => item.value),
        existingRules: customRules,
      });
    } catch {
      return null;
    }
  })() : null;

  return (
    <section className="custom-routing-panel" aria-label="自定义分流规则">
      <div className="custom-routing-heading">
        <div><strong>自定义分流规则</strong><small>按列表顺序写入 rules，可使用内置组、自定义组或 DIRECT / REJECT。</small></div>
        <div className="custom-routing-actions">
          <button className="secondary-button compact-button" type="button" onClick={() => setBatchPreviewOpen((open) => !open)}>批量导入</button>
          <button className="secondary-button compact-button" type="button" onClick={addRule}><Plus size={14} />添加规则</button>
        </div>
      </div>

      {batchPreviewOpen ? (
        <div className="custom-rule-batch">
          <textarea className="form-control" value={batchText} onChange={(event) => setBatchText(event.target.value)} placeholder={'DOMAIN-SUFFIX,example.com,DIRECT\nIP-CIDR,192.168.0.0/16,DIRECT,no-resolve'} rows={4} />
          <div className="custom-rule-batch-footer">
            <small>仅导入单条 Mihomo rules，RULE-SET 请在下方通过 URL 内容识别。</small>
            <button className="secondary-button compact-button" type="button" onClick={previewBatch}>预览</button>
            {batchPreview?.canImport ? <button className="primary-button compact-button" type="button" onClick={applyBatch}>导入 {batchPreview.readyCount} 条</button> : null}
          </div>
          {batchError ? <small className="form-error">{batchError}</small> : null}
          {batchPreview ? <div className="rule-import-summary">可导入 {batchPreview.readyCount} 条 · 重复 {batchPreview.duplicateCount} 条 · 跳过 {batchPreview.skippedCount} 条 · 错误 {batchPreview.errorCount} 条</div> : null}
          {batchPreview?.items.length ? <ul className="rule-import-preview">{batchPreview.items.slice(0, 12).map((item) => <li key={`${item.lineNumber}-${item.raw}`} className={`status-${item.status}`}><span>第 {item.lineNumber} 行</span><code>{item.raw || "（空行）"}</code><small>{item.message}</small></li>)}</ul> : null}
        </div>
      ) : null}

      {orderedItems.length ? (
        <div className="custom-rule-list">
          {orderedItems.map((entry, index) => {
            const key = ruleOrderKey(entry.kind, entry.id);
            return entry.kind === "rule" ? (
              <div className="custom-rule-row" key={key}>
                <div className="custom-rule-order-buttons"><button className="icon-button compact" type="button" title="上移规则" aria-label="上移规则" disabled={index === 0} onClick={() => moveRule(key, -1)}><ArrowUp size={13} /></button><button className="icon-button compact" type="button" title="下移规则" aria-label="下移规则" disabled={index === orderedItems.length - 1} onClick={() => moveRule(key, 1)}><ArrowDown size={13} /></button></div>
                <select className="form-control custom-rule-type" aria-label="规则类型" value={entry.rule.type} onChange={(event) => updateRule(entry.id, { type: event.target.value as CustomRule["type"] })}>{CUSTOM_RULE_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}</select>
                <input className="form-control custom-rule-value" aria-label="规则值" value={entry.rule.value} onChange={(event) => updateRule(entry.id, { value: event.target.value })} placeholder="例如 example.com" />
                <select className="form-control custom-rule-target" aria-label="规则策略" value={targetValue(entry.rule.target)} onChange={(event) => updateRule(entry.id, { target: targetFromValue(event.target.value) })}>{targetOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
                {(entry.rule.type === "IP-CIDR" || entry.rule.type === "IP-CIDR6") ? <label className="custom-rule-no-resolve"><input type="checkbox" checked={Boolean(entry.rule.noResolve)} onChange={(event) => updateRule(entry.id, { noResolve: event.target.checked })} />no-resolve</label> : null}
                <button className="icon-button compact danger" type="button" title="删除规则" aria-label="删除规则" onClick={() => removeRule(entry.id)}><Trash2 size={14} /></button>
              </div>
            ) : (
              <div className="custom-rule-row custom-rule-set-row" key={key}>
                <div className="custom-rule-order-buttons"><button className="icon-button compact" type="button" title="上移规则集" aria-label="上移规则集" disabled={index === 0} onClick={() => moveRule(key, -1)}><ArrowUp size={13} /></button><button className="icon-button compact" type="button" title="下移规则集" aria-label="下移规则集" disabled={index === orderedItems.length - 1} onClick={() => moveRule(key, 1)}><ArrowDown size={13} /></button></div>
                <div className="custom-rule-set-info"><strong>{entry.ruleSet.name}</strong><small>{formatLabel(entry.ruleSet.format ?? "mrs")} · {entry.ruleSet.behavior}</small><code>{entry.ruleSet.path}</code></div>
                <select className="form-control custom-rule-target" aria-label="规则集策略" value={targetValue(entry.ruleSet.target)} onChange={(event) => onRuleSetsChange(customRuleSets.map((ruleSet) => ruleSet.id === entry.id ? { ...ruleSet, target: targetFromValue(event.target.value) } : ruleSet))}>{targetOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
                <button className="icon-button compact danger" type="button" title="删除规则集" aria-label="删除规则集" onClick={() => removeRuleSet(entry.id)}><Trash2 size={14} /></button>
              </div>
            );
          })}
        </div>
      ) : <p className="custom-rule-empty">还没有添加自定义规则。</p>}

      <div className="custom-rule-set-add">
        <div className="custom-routing-heading"><div><strong>规则集 URL</strong><small>识别真实内容后再写入 provider，MRS、文本和 YAML 保持各自格式。</small></div></div>
        <div className="custom-rule-set-form">
          <input className="form-control" value={ruleSetUrl} onChange={(event) => setRuleSetUrl(event.target.value)} placeholder="https://example.com/rules.mrs 或 .yaml / .txt" aria-label="规则集 URL" />
          <input className="form-control" value={ruleSetName} onChange={(event) => setRuleSetName(event.target.value)} placeholder="名称（可选）" aria-label="规则集名称" />
          <select className="form-control" aria-label="规则集目标策略" value={ruleSetTarget} onChange={(event) => setRuleSetTarget(event.target.value)}>{targetOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
          <button className="secondary-button compact-button" type="button" disabled={!ruleSetUrl.trim() || ruleSetBusy} onClick={() => void detectRuleSet()}><FileSearch size={14} />{ruleSetBusy ? "识别中…" : "识别"}</button>
        </div>
        {ruleSetError ? <small className="form-error">{ruleSetError}</small> : null}
        {detected ? <div className="rule-set-detection"><span>识别为 <strong>{formatLabel(detected.format)}</strong> / <strong>{detected.behavior}</strong></span><button className="primary-button compact-button" type="button" onClick={addDetectedRuleSet}>加入规则集</button></div> : null}
      </div>
    </section>
  );
}
