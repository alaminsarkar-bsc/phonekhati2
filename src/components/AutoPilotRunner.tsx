import { useEffect, useState } from 'react';
import {
  Volume2,
  VolumeX,
  SkipForward,
  X,
  CheckCircle2,
  Bot,
  ArrowRight,
} from 'lucide-react';
import { TestId, TestResult, TestStatus } from '../types';
import { TEST_META, statusGlyph, statusLabelBn, statusTextColor } from '../utils/diagnostics';
import { speakBn, stopSpeaking } from '../utils/voice';
import { MemoryStorageTest } from './tests/MemoryStorageTest';
import { AudioLoopbackTest } from './tests/AudioLoopbackTest';
import { DisplayColorTest, TouchGridTest } from './tests/TouchDisplayTests';
import {
  BatteryPowerTest,
  CameraOpticsTest,
  MotionSensorsTest,
  PhysicalChecklistTest,
} from './tests/CameraSensorBatteryTests';

interface AutoPilotRunnerProps {
  open: boolean;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  results: Record<TestId, TestResult>;
  imei: string;
  onImeiChange: (v: string) => void;
  onSaveResult: (id: TestId, partial: Omit<TestResult, 'id' | 'updatedAt'>) => void;
  onClose: () => void;
  onFinishToReport: () => void;
}

const SEQUENCE: Array<{
  id: TestId;
  voicePrompt: string;
  actionHint: string;
  autoAdvanceOnPass?: boolean;
}> = [
  {
    id: 'memory_storage',
    voicePrompt:
      'অটো পাইলট স্ক্যান শুরু হচ্ছে। প্রথমে আপনার ফোনের র‍্যাম এবং স্টোরেজের আসল স্পিড ও হ্যাশ ইন্টিগ্রিটি পরীক্ষা চলছে। অনুগ্রহ করে কয়েক সেকেন্ড অপেক্ষা করুন।',
    actionHint: 'স্বয়ংক্রিয়ভাবে RAM ও eMMC/UFS স্ট্রেস টেস্ট চলছে...',
    autoAdvanceOnPass: true,
  },
  {
    id: 'battery_power',
    voicePrompt:
      'এখন ব্যাটারি ও চার্জিং অবস্থা পড়া হচ্ছে। চার্জিং ও তাপমাত্রা ভালো থাকলে পাস বাটনে প্রেস করুন।',
    actionHint: 'ব্যাটারি তথ্য স্বয়ংক্রিয়ভাবে পড়া হয়েছে। নিশ্চিত করে এগিয়ে যান।',
  },
  {
    id: 'motion_sensors',
    voicePrompt:
      'এবার সেন্সর ও ভাইব্রেশন পরীক্ষা। ভাইব্রেশন টেস্ট বাটনে প্রেস করে দেখুন ফোন কাঁপে কি না।',
    actionHint: 'ভাইব্রেশন ও সেন্সর অনুমতি বাটনে প্রেস করুন।',
  },
  {
    id: 'audio_loopback',
    voicePrompt:
      'এবার স্পিকার ও মাইক্রোফোন অটো লুপব্যাক পরীক্ষা। অটো লুপব্যাক বাটনে প্রেস করে মাইক্রোফোন অনুমতি চাইলে Allow প্রেস করুন।',
    actionHint: 'মাইক্রোফোন অনুমতি দিন (Allow প্রেস করুন) — ফোন নিজেই শব্দ শুনে বুঝবে।',
  },
  {
    id: 'camera_optics',
    voicePrompt:
      'এবার ক্যামেরা পরীক্ষা। ক্যামেরা চালু করুন বাটনে প্রেস করে অনুমতি দিন এবং ছবি পরিষ্কার কি না দেখুন।',
    actionHint: 'ক্যামেরা অনুমতি দিয়ে Allow প্রেস করুন এবং শার্পনেস মাপুন।',
  },
  {
    id: 'touch_grid',
    voicePrompt:
      'এবার টাচ স্ক্রিন পরীক্ষা। সবগুলো ঘরে আঙুল ঘুরিয়ে পরীক্ষা করুন কোনো ডেড জোন আছে কি না।',
    actionHint: 'সবুজ না হওয়া পর্যন্ত সব ঘরে আঙুল টেনে নিন।',
    autoAdvanceOnPass: true,
  },
  {
    id: 'display_color',
    voicePrompt:
      'এবার ডিসপ্লে ও ডেড পিক্সেল পরীক্ষা। রঙগুলোতে ট্যাপ করে দেখুন স্ক্রিনে কোনো দাগ বা ছায়া আছে কি না।',
    actionHint: 'লাল, সবুজ, নীল, সাদা ও কালো স্ক্রিন দেখে নিশ্চিত করুন।',
  },
  {
    id: 'physical_check',
    voicePrompt:
      'সর্বশেষ ধাপ। ফোনের বাইরের বডি, স্ক্রু, চার্জিং পোর্ট এবং সম্ভব হলে IMEI নম্বর মিলিয়ে রিপোর্ট কার্ড তৈরি করুন।',
    actionHint: 'চেকলিস্ট পূরণ করে রিপোর্ট কার্ড তৈরি করুন।',
  },
];

export function AutoPilotRunner({
  open,
  voiceEnabled,
  onToggleVoice,
  results,
  imei,
  onImeiChange,
  onSaveResult,
  onClose,
  onFinishToReport,
}: AutoPilotRunnerProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [completedAll, setCompletedAll] = useState(false);

  const currentStep = SEQUENCE[stepIdx];
  const currentMeta = currentStep
    ? TEST_META.find((t) => t.id === currentStep.id)
    : undefined;

  // Reset on open
  useEffect(() => {
    if (open) {
      setStepIdx(0);
      setCompletedAll(false);
    } else {
      stopSpeaking();
    }
  }, [open]);

  // Speak Bengali guidance whenever step changes
  useEffect(() => {
    if (!open || completedAll || !currentStep) return;
    speakBn(currentStep.voicePrompt, voiceEnabled);
  }, [open, stepIdx, completedAll, currentStep, voiceEnabled]);

  if (!open) return null;

  const goNext = () => {
    if (stepIdx + 1 < SEQUENCE.length) {
      setStepIdx((i) => i + 1);
    } else {
      setCompletedAll(true);
      speakBn(
        'অভিনন্দন! সব পরীক্ষা সম্পন্ন হয়েছে। এখন আপনার ভেরিফাইযোগ্য কিউ আর রিপোর্ট কার্ড দেখুন।',
        voiceEnabled
      );
    }
  };

  const handleSave = (id: TestId, partial: Omit<TestResult, 'id' | 'updatedAt'>) => {
    onSaveResult(id, partial);
    if (currentStep?.autoAdvanceOnPass && partial.status === TestStatus.PASS) {
      setTimeout(() => goNext(), 950);
    }
  };

  const overallProgress = completedAll
    ? 100
    : Math.round(((stepIdx + 0.15) / SEQUENCE.length) * 100);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[80] w-screen h-[100dvh] bg-[#060A10] lab-grid flex flex-col overflow-hidden"
    >
      <div className="relative w-full h-full flex flex-col overflow-hidden max-w-6xl mx-auto sm:border-x sm:border-slate-800/70 bg-[#080D16]/95">
        {!completedAll && (
          <div className="pointer-events-none fixed inset-0 z-10 flex items-center animate-scan-sweep opacity-35">
            <div className="w-full h-12 laser-beam-core flex items-center">
              <div className="w-full h-px bg-cyan-400/80" />
            </div>
          </div>
        )}
        {/* Robotic HUD Top Strip */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-800 bg-[#060A10] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg border border-cyan-500/40 bg-cyan-500/10 flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5 text-cyan-300" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-mono text-cyan-400">
                {completedAll
                  ? 'AUTO-PILOT COMPLETE'
                  : `STEP ${stepIdx + 1} / ${SEQUENCE.length} · VOICE GUIDED`}
              </div>
              <h2 className="text-sm sm:text-base font-bold text-slate-50 truncate">
                {completedAll
                  ? 'সবগুলো ডায়াগনস্টিক সম্পন্ন'
                  : currentMeta?.title}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleVoice}
              aria-label={voiceEnabled ? 'ভয়েস বন্ধ করুন' : 'ভয়েস চালু করুন'}
              className={`min-h-[38px] px-3 rounded-lg border inline-flex items-center gap-1.5 text-xs cursor-pointer ${
                voiceEnabled
                  ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300'
                  : 'border-slate-700 text-slate-400'
              }`}
            >
              {voiceEnabled ? (
                <Volume2 className="w-3.5 h-3.5" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">{voiceEnabled ? 'ভয়েস চালু' : 'মিউট'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                onClose();
              }}
              aria-label="অটো-পাইলট বন্ধ করুন"
              className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-800 hover:border-slate-600 flex items-center justify-center text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Continuous Progress Rail */}
        <div className="h-1 bg-slate-900">
          <div
            className="h-full bg-cyan-400 transition-transform duration-300 origin-left"
            style={{ transform: `scaleX(${overallProgress / 100})` }}
          />
        </div>

        {/* Step Status Ribbon */}
        <div className="px-5 py-2.5 border-b border-slate-800/80 bg-[#080D16] flex items-center gap-2 overflow-x-auto">
          {SEQUENCE.map((s, idx) => {
            const st = results[s.id]?.status || TestStatus.PENDING;
            const meta = TEST_META.find((t) => t.id === s.id);
            const active = !completedAll && idx === stepIdx;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setCompletedAll(false);
                  setStepIdx(idx);
                }}
                className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                    : `border border-transparent hover:bg-slate-800/60 ${statusTextColor(st)}`
                }`}
              >
                {statusGlyph(st)} {meta?.shortTitle}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {completedAll ? (
            <div className="py-10 text-center space-y-5">
              <div className="w-16 h-16 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8 text-emerald-400" />
              </div>
              <div className="space-y-2 max-w-md mx-auto">
                <h3 className="text-2xl font-bold text-slate-50">
                  পূর্ণ অটো-পাইলট স্ক্যান সম্পন্ন!
                </h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  এখন আপনি আপনার ফোনের বিস্তারিত স্কোর, RAM/স্টোরেজ ফলাফল ও যাচাইযোগ্য QR রিপোর্ট কার্ড ডাউনলোড বা শেয়ার করতে পারবেন।
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  stopSpeaking();
                  onFinishToReport();
                }}
                className="min-h-[46px] inline-flex items-center gap-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 px-6 py-2.5 text-sm font-semibold text-slate-950 cursor-pointer"
              >
                QR রিপোর্ট কার্ড দেখুন
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <>
              {/* Voice instruction bar */}
              <div className="rounded-xl border border-cyan-500/25 bg-cyan-950/20 px-4 py-3 flex items-center justify-between gap-3">
                <p className="text-xs sm:text-sm text-cyan-100 leading-relaxed">
                  {currentStep.actionHint}
                </p>
                <button
                  type="button"
                  onClick={() => speakBn(currentStep.voicePrompt, true)}
                  className="text-xs text-cyan-300 hover:text-cyan-200 whitespace-nowrap shrink-0 cursor-pointer underline-offset-4 hover:underline"
                >
                  আবার শুনুন
                </button>
              </div>

              {currentStep.id === 'memory_storage' && (
                <MemoryStorageTest
                  key="auto-mem"
                  currentResult={results.memory_storage}
                  autoStart={true}
                  onSave={(r) => handleSave('memory_storage', r)}
                />
              )}

              {currentStep.id === 'battery_power' && (
                <BatteryPowerTest
                  key="auto-bat"
                  onSave={(r) => handleSave('battery_power', r)}
                />
              )}

              {currentStep.id === 'motion_sensors' && (
                <MotionSensorsTest
                  key="auto-sen"
                  onSave={(r) => handleSave('motion_sensors', r)}
                />
              )}

              {currentStep.id === 'audio_loopback' && (
                <AudioLoopbackTest
                  key="auto-aud"
                  currentResult={results.audio_loopback}
                  onSave={(r) => handleSave('audio_loopback', r)}
                />
              )}

              {currentStep.id === 'camera_optics' && (
                <CameraOpticsTest
                  key="auto-cam"
                  onSave={(r) => handleSave('camera_optics', r)}
                />
              )}

              {currentStep.id === 'touch_grid' && (
                <TouchGridTest
                  key="auto-tch"
                  onSave={(r) => handleSave('touch_grid', r)}
                />
              )}

              {currentStep.id === 'display_color' && (
                <DisplayColorTest
                  key="auto-dsp"
                  onSave={(r) => handleSave('display_color', r)}
                />
              )}

              {currentStep.id === 'physical_check' && (
                <PhysicalChecklistTest
                  key="auto-phy"
                  imei={imei}
                  onImeiChange={onImeiChange}
                  onSave={(r) => handleSave('physical_check', r)}
                />
              )}
            </>
          )}
        </div>

        {/* Footer Controls */}
        {!completedAll && (
          <div className="px-5 py-3.5 border-t border-slate-800 bg-[#070C14] flex items-center justify-between gap-3">
            <div className="text-xs font-mono text-slate-400">
              বর্তমান অবস্থা:{' '}
              <span className={statusTextColor(results[currentStep.id].status)}>
                {statusGlyph(results[currentStep.id].status)}{' '}
                {statusLabelBn(results[currentStep.id].status)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {stepIdx > 0 && (
                <button
                  type="button"
                  onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-700 text-xs text-slate-200 hover:border-slate-500 cursor-pointer"
                >
                  আগের ধাপ
                </button>
              )}
              <button
                type="button"
                onClick={goNext}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-xs font-semibold text-slate-950 cursor-pointer whitespace-nowrap"
              >
                {stepIdx + 1 < SEQUENCE.length ? (
                  <>
                    পরবর্তী ধাপ <SkipForward className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    রিপোর্ট তৈরি করুন <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
