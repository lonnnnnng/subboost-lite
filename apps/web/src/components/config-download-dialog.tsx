"use client";

import { useEffect, useRef, useState } from "react";
import { Download, X } from "lucide-react";

export function ConfigDownloadDialog({
  defaultName,
  onClose,
  onDownload,
}: {
  defaultName: string;
  onClose: () => void;
  onDownload: (name: string) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(defaultName);

  useEffect(() => {
    const dialog = dialogRef.current;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.showModal();
    // long: 原生模态框负责锁定键盘焦点，关闭后回到触发下载的按钮，避免焦点跳到页面开头。
    return () => { dialog?.close(); trigger?.focus({ preventScroll: true }); };
  }, []);

  return (
    <dialog
      className="config-download-dialog"
      ref={dialogRef}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      aria-labelledby="config-download-title"
      aria-describedby="config-download-description"
    >
      <div className="config-download-heading">
        <h2 id="config-download-title">下载配置</h2>
        <button className="icon-button compact" type="button" onClick={onClose} aria-label="关闭下载设置"><X size={17} /></button>
      </div>
      <p id="config-download-description">默认使用系统生成的配置名称，也可以在下载前修改。</p>
      <form onSubmit={(event) => { event.preventDefault(); if (name.trim()) onDownload(name.trim()); }}>
        <label htmlFor="config-download-name">配置名称</label>
        <div className="config-download-name-field">
          <input id="config-download-name" autoFocus value={name} maxLength={120} onChange={(event) => setName(event.target.value)} />
          <span aria-hidden="true">.yaml</span>
        </div>
        <div className="config-download-footer">
          <button className="secondary-button" type="button" onClick={onClose}>取消</button>
          <button className="primary-button" type="submit" disabled={!name.trim()}><Download size={16} />下载配置</button>
        </div>
      </form>
    </dialog>
  );
}
