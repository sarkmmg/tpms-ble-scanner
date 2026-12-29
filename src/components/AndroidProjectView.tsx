import { useState } from 'react';
import { Check, Copy, Download, FileCode2, FolderGit2 } from 'lucide-react';
import {
  ANDROID_PROJECT_FILES,
  downloadAndroidProjectZip,
  type AndroidProjectFile,
} from '../lib/androidProjectFiles';

const GROUPS: AndroidProjectFile['group'][] = [
  'Kotlin წყარო',
  'Android კონფიგურაცია',
  'CI / Gradle',
];

export function AndroidProjectView() {
  const [selectedPath, setSelectedPath] = useState(ANDROID_PROJECT_FILES[0].path);
  const [copied, setCopied] = useState(false);

  const activeFile =
    ANDROID_PROJECT_FILES.find((f) => f.path === selectedPath) ??
    ANDROID_PROJECT_FILES[0];

  const lines = activeFile.content.replace(/\r\n/g, '\n').split('\n');

  const handleCopyFile = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="space-y-6">
      {/* Main Split Explorer */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-[300px_1fr] items-start">
        {/* File Tree */}
        <aside className="rounded-xl border border-[#30363D] bg-[#161B22] p-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#21262D]">
            <div className="flex items-center gap-2">
              <FolderGit2 className="w-4 h-4 text-[#58A6FF]" aria-hidden="true" />
              <h1 className="text-sm font-semibold text-[#E6EDF3]">
                პროექტის ფაილები
              </h1>
            </div>
            <span className="font-mono text-xs text-[#8B949E]">
              {ANDROID_PROJECT_FILES.length} ფაილი
            </span>
          </div>

          <div className="mt-3 space-y-4">
            {GROUPS.map((group) => {
              const items = ANDROID_PROJECT_FILES.filter((f) => f.group === group);
              return (
                <div key={group}>
                  <p className="px-2 pb-1.5 text-[11px] font-medium text-[#8B949E]">
                    {group}
                  </p>
                  <div className="space-y-0.5">
                    {items.map((file) => {
                      const isActive = file.path === activeFile.path;
                      return (
                        <button
                          key={file.path}
                          type="button"
                          onClick={() => setSelectedPath(file.path)}
                          className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-[#21262D] text-[#E6EDF3] font-medium'
                              : 'text-[#8B949E] hover:bg-[#0D1117]/60 hover:text-[#E6EDF3]'
                          }`}
                        >
                          <FileCode2
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isActive ? 'text-[#58A6FF]' : 'text-[#8B949E]'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="font-mono truncate">{file.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Source Viewer */}
        <div className="rounded-xl border border-[#30363D] bg-[#161B22] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#21262D] px-5 py-3.5">
            <div className="min-w-0">
              <p className="font-mono text-xs font-semibold text-[#58A6FF] truncate">
                {activeFile.path}
              </p>
              <p className="mt-0.5 text-xs text-[#8B949E]">
                {activeFile.description}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyFile}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#30363D] bg-[#0D1117] px-3 py-1.5 text-xs font-medium text-[#E6EDF3] hover:border-[#58A6FF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#3FB950]" aria-hidden="true" />
                    დაკოპირდა
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    კოპირება
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={downloadAndroidProjectZip}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#238636] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#2EA043] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                სრული ZIP
              </button>
            </div>
          </div>

          <div className="overflow-x-auto bg-[#0D1117] p-4 max-h-[560px] overflow-y-auto">
            <table className="w-full border-collapse font-mono text-xs leading-relaxed">
              <tbody>
                {lines.map((line, index) => (
                  <tr key={index} className="hover:bg-[#161B22]/70">
                    <td className="w-10 select-none pr-4 text-right text-[#484F58] align-top tabular-nums">
                      {index + 1}
                    </td>
                    <td className="whitespace-pre text-[#E6EDF3]">{line}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* APK Build Instructions */}
      <section className="rounded-xl border border-[#30363D] bg-[#161B22] p-5">
        <h2 className="text-sm font-semibold text-[#E6EDF3]">
          Android APK-ის აწყობის ინსტრუქცია
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-3 text-xs leading-relaxed text-[#8B949E]">
          <div>
            <p className="font-medium text-[#E6EDF3]">
              01. გადმოწერა და GitHub-ზე ატვირთვა
            </p>
            <p className="mt-1.5">
              დააჭირე „ZIP ექსპორტი“-ს — არქივში უკვე ჩაშენებულია Kotlin ფაილები,
              AndroidManifest.xml, Gradle 8.9 კონფიგურაცია და GitHub Actions workflow.
            </p>
          </div>
          <div>
            <p className="font-medium text-[#E6EDF3]">
              02. ავტომატური APK GitHub Actions-ით
            </p>
            <p className="mt-1.5">
              main ბრენჩზე ატვირთვის შემდეგ გახსენი Actions → Build Android APK.
              აწყობის დასრულებისას ჩამოტვირთე არტეფაქტი <span className="font-mono text-[#C9D1D9]">tpms-scanner-apk</span>.
            </p>
          </div>
          <div>
            <p className="font-medium text-[#E6EDF3]">
              03. Android 12+ BLE ნებართვები
            </p>
            <p className="mt-1.5">
              მანიფესტში გაწერილია <span className="font-mono text-[#C9D1D9]">BLUETOOTH_SCAN (neverForLocation)</span> და{' '}
              <span className="font-mono text-[#C9D1D9]">BLUETOOTH_CONNECT</span> Android 12+-ისთვის, ხოლო Location ნებართვა Android 11 და ძველი ვერსიებისთვის.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
