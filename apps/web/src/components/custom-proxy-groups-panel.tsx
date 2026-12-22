"use client";

import { useMemo } from "react";
import { Plus, Trash2 } from "lucide-react";
import { REGION_PRESETS } from "@subboost/core/proxy-group-advanced";
import { DEFAULT_LOAD_BALANCE_STRATEGY, LOAD_BALANCE_STRATEGIES } from "@subboost/core/types/config";
import type { CustomProxyGroup, LoadBalanceStrategy, NodeRegion, ProxyGroupGroupType } from "@subboost/core/types/config";

type SourceOption = { id: string; name: string };
type Props = {
  groups: CustomProxyGroup[];
  sources: SourceOption[];
  onChange: (groups: CustomProxyGroup[]) => void;
};

const EDITABLE_GROUP_TYPES: Array<{ value: Exclude<ProxyGroupGroupType, "fallback">; label: string }> = [
  { value: "select", label: "手动选择" },
  { value: "url-test", label: "自动测速" },
  { value: "load-balance", label: "负载均衡" },
  { value: "direct-first", label: "优先直连" },
  { value: "reject-first", label: "优先拒绝" },
];

function groupTypeValue(groupType: ProxyGroupGroupType): Exclude<ProxyGroupGroupType, "fallback"> {
  return groupType === "fallback" ? "select" : groupType;
}

function splitMemberNames(value: string): string[] {
  return [...new Set(value.split(/[\n,，]+/).map((item) => item.trim()).filter(Boolean))];
}

function memberNames(value: CustomProxyGroup["advanced"], field: "extraMembers" | "excludedMembers"): string {
  return (value?.[field] ?? []).filter((member) => member.kind === "node").map((member) => member.name).join("\n");
}

function nodeMembers(value: string): Array<{ kind: "node"; name: string }> {
  return splitMemberNames(value).map((name) => ({ kind: "node", name }));
}

export function CustomProxyGroupsPanel({ groups, sources, onChange }: Props) {
  const sourceNames = useMemo(() => new Map(sources.map((source) => [source.id, source.name])), [sources]);

  function update(id: string, patch: Partial<CustomProxyGroup>) {
    onChange(groups.map((group) => group.id === id ? { ...group, ...patch } : group));
  }

  function updateAdvanced(id: string, patch: Partial<NonNullable<CustomProxyGroup["advanced"]>>) {
    onChange(groups.map((group) => group.id === id ? { ...group, advanced: { ...group.advanced, ...patch } } : group));
  }

  function addGroup() {
    const id = `custom-${Date.now().toString(36)}`;
    onChange([...groups, {
      id,
      name: `自定义组 ${groups.length + 1}`,
      emoji: "🌐",
      groupType: "select",
      includeInGroupMembers: true,
      advanced: {},
    }]);
  }

  function removeGroup(id: string) {
    onChange(groups.filter((group) => group.id !== id));
  }

  return (
    <section className="custom-proxy-groups-panel" aria-label="自定义代理组">
      <div className="custom-routing-heading">
        <div><strong>自定义代理组</strong><small>规则可将流量指向这里创建的组。故障转移不会作为新建选项提供。</small></div>
        <button className="secondary-button compact-button" type="button" onClick={addGroup}><Plus size={14} />添加代理组</button>
      </div>
      {groups.length === 0 ? <p className="custom-rule-empty">还没有自定义代理组。</p> : null}
      <div className="custom-proxy-group-list">
        {groups.map((group) => (
          <article className="custom-proxy-group-card" key={group.id}>
            <div className="custom-proxy-group-main">
              <input className="form-control custom-group-emoji" aria-label="组图标" value={group.emoji} maxLength={8} onChange={(event) => update(group.id, { emoji: event.target.value })} />
              <input className="form-control custom-group-name" aria-label="组名称" value={group.name} maxLength={80} onChange={(event) => update(group.id, { name: event.target.value })} />
              <select className="form-control custom-group-type" aria-label="组类型" value={groupTypeValue(group.groupType)} onChange={(event) => update(group.id, { groupType: event.target.value as Exclude<ProxyGroupGroupType, "fallback"> })}>
                {EDITABLE_GROUP_TYPES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              <label className="custom-group-enabled"><input type="checkbox" checked={group.enabled !== false} onChange={(event) => update(group.id, { enabled: event.target.checked })} />启用</label>
              <button className="icon-button compact danger" type="button" title="删除自定义组" aria-label={`删除 ${group.name}`} onClick={() => removeGroup(group.id)}><Trash2 size={14} /></button>
            </div>
            {group.groupType === "load-balance" ? (
              <label className="custom-group-strategy"><span>负载均衡策略</span><select className="form-control" value={group.strategy ?? DEFAULT_LOAD_BALANCE_STRATEGY} onChange={(event) => update(group.id, { strategy: event.target.value as LoadBalanceStrategy })}>{LOAD_BALANCE_STRATEGIES.map((strategy) => <option key={strategy} value={strategy}>{strategy}</option>)}</select></label>
            ) : null}
            <label className="custom-group-include"><input type="checkbox" checked={group.includeInGroupMembers !== false} onChange={(event) => update(group.id, { includeInGroupMembers: event.target.checked })} />允许其他策略组包含此组</label>
            <details className="custom-group-advanced">
              <summary>成员筛选与顺序</summary>
              <div className="custom-group-advanced-body">
                <label className="custom-group-filter-field"><span>只从这些来源选择</span><select multiple value={group.advanced?.sourceIds ?? []} onChange={(event) => updateAdvanced(group.id, { sourceIds: [...event.currentTarget.selectedOptions].map((option) => option.value) })}>{sources.map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}</select><small>不选表示所有来源；可按住 Command 或 Ctrl 多选。</small></label>
                {group.advanced?.sourceIds?.length ? <small className="custom-group-source-names">当前来源 {group.advanced.sourceIds.map((id) => sourceNames.get(id) ?? id).join("、")}</small> : null}
                <div className="custom-group-region-options"><strong>区域过滤</strong><div>{REGION_PRESETS.map((region) => {
                  const checked = (group.advanced?.regions ?? []).includes(region.id);
                  return <label key={region.id}><input type="checkbox" checked={checked} onChange={() => {
                    const current = group.advanced?.regions ?? [];
                    const regions = checked ? current.filter((item) => item !== region.id) : [...current, region.id];
                    updateAdvanced(group.id, { regions: regions as NodeRegion[] });
                  }} />{region.emoji} {region.label}</label>;
                })}</div></div>
                <div className="custom-group-regex-row"><label><span>名称包含正则</span><input className="form-control" value={group.advanced?.includeRegex ?? ""} onChange={(event) => updateAdvanced(group.id, { includeRegex: event.target.value })} placeholder="例如 香港|日本" /></label><label><span>名称排除正则</span><input className="form-control" value={group.advanced?.excludeRegex ?? ""} onChange={(event) => updateAdvanced(group.id, { excludeRegex: event.target.value })} placeholder="例如 过期|流量" /></label></div>
                <div className="custom-group-members-row"><label><span>额外加入节点</span><textarea className="form-control" rows={3} value={memberNames(group.advanced, "extraMembers")} onChange={(event) => updateAdvanced(group.id, { extraMembers: nodeMembers(event.target.value) })} placeholder="每行一个节点名称" /></label><label><span>从组内排除节点</span><textarea className="form-control" rows={3} value={memberNames(group.advanced, "excludedMembers")} onChange={(event) => updateAdvanced(group.id, { excludedMembers: nodeMembers(event.target.value) })} placeholder="每行一个节点名称" /></label></div>
              </div>
            </details>
          </article>
        ))}
      </div>
    </section>
  );
}
