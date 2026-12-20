import React, { useEffect, useState } from 'react';
import { X, Smartphone, Copy, Check, FolderInput, Wifi } from 'lucide-react';
import { api, copyText } from '../lib/api.js';

export default function QrModal({ open, onClose }) {
  const [info, setInfo] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    api('/api/system/access-info').then(setInfo).catch(() => {});
  }, [open]);

  if (!open) return null;

  const handleCopy = async () => {
    if (!info?.mobileUrl) return;
    await copyText(info.mobileUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 border border-slate-200" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 text-base">手机扫码极速采集</h3>
              <p className="text-xs text-slate-500">同一 Wi-Fi 下免装 App 直连本机 SQLite</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col items-center bg-slate-50 rounded-xl p-5 border border-slate-200/80">
          {info?.qrDataUrl ? (
            <img src={info.qrDataUrl} alt="手机扫码入口" className="w-52 h-52 rounded-xl bg-white p-2 shadow-xs border border-slate-100" />
          ) : (
            <div className="w-52 h-52 rounded-xl bg-slate-200 animate-pulse" />
          )}
          <div className="mt-3 flex items-center gap-1.5 text-xs text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
            <Wifi className="w-3.5 h-3.5" />
            <span>请确保手机与这台 Mac 连接同一 Wi-Fi</span>
          </div>
          {info?.mobileUrl && (
            <div className="mt-3 w-full flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2">
              <code className="text-xs text-slate-700 truncate flex-1">{info.mobileUrl}</code>
              <button onClick={handleCopy} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1 shrink-0">
                {copied ? <><Check className="w-3.5 h-3.5" />已复制</> : <><Copy className="w-3.5 h-3.5" />复制</>}
              </button>
            </div>
          )}
        </div>

        <div className="mt-4 bg-amber-50/70 border border-amber-200/70 rounded-xl p-3.5 text-xs text-amber-900 space-y-1">
          <div className="font-semibold flex items-center gap-1.5">
            <FolderInput className="w-4 h-4 text-amber-600" />
            外出不在家时的兜底采集通道
          </div>
          <p className="text-amber-800/90 leading-relaxed">
            在校外拍完试卷与答题卡后，回电脑旁用 AirDrop 或微信拖入本地 <code className="bg-amber-100 px-1 rounded">data/inbox/</code> 目录，首页会自动识别并支持一键归档到对应考试与学生。
          </p>
        </div>

        <div className="mt-4 flex justify-between items-center">
          <a href="/m" target="_blank" rel="noreferrer" className="text-xs text-indigo-600 hover:underline">
            在当前浏览器预览手机采集页 (/m) →
          </a>
          <button onClick={onClose} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800">
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
