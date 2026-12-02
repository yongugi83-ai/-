import courtDailyCsv from './csv/court_daily.csv?raw';
import facilityEventsCsv from './csv/facility_events.csv?raw';
import studentWorkersCsv from './csv/student_workers.csv?raw';
import complaintsCsv from './csv/complaints.csv?raw';
import trainingStatusCsv from './csv/training_status.csv?raw';
import {
  DEFAULT_SHIFT_TIME_RULES,
  INITIAL_SCHEDULE_CSV,
} from './initialScheduleCsv';
import type {
  InstructorContact,
  PortalAllState,
  TennisBroadcastPayload,
} from '../types/portal';
import { parseScheduleCsv } from '../utils/csvParser';
import {
  parseComplaintsCsv,
  parseCourtDailyCsv,
  parseFacilityEventsCsv,
  parseStudentWorkersCsv,
  parseTrainingStatusCsv,
} from '../utils/portalCsvParsers';

const parsedCourt = parseCourtDailyCsv(courtDailyCsv);

export const DEFAULT_TENNIS_BROADCAST: TennisBroadcastPayload = {
  masterEnabled: true,
  skipOnClosedDays: true,
  engineMode: 'ai_tts',
  volume: 0.9,
  preEndConfig: {
    enabled: true,
    text: '양벌테니스돔 이용객 여러분께 안내 말씀드립니다. 이번 회차 이용 종료 시간 10분 전입니다. 마무리 경기 후 개인 소지품과 코트 정리를 준비하여 주시기 바랍니다.',
    voiceName: 'Kore',
    voiceStyle: '차분하고 또렷한 공공 체육센터 아나운서 목소리',
    chimeEnabled: true,
    stopMode: 'both',
    repeatCount: 2,
    maxDurationSec: 60,
    intervalSec: 4,
  },
  onEndConfig: {
    enabled: true,
    text: '안내 말씀드립니다. 이번 회차 테니스장 이용 시간이 종료되었습니다. 다음 회차 이용객을 위해 코트 정비 및 정리 후 신속히 퇴장하여 주시기 바랍니다. 감사합니다.',
    voiceName: 'Kore',
    voiceStyle: '차분하고 또렷한 공공 체육센터 아나운서 목소리',
    chimeEnabled: true,
    stopMode: 'both',
    repeatCount: 3,
    maxDurationSec: 90,
    intervalSec: 4,
  },
  weekdaySlots: [
    { id: 'wd-1', label: '평일 1회차', startTime: '06:00', endTime: '08:00', enabled: true },
    { id: 'wd-2', label: '평일 2회차', startTime: '08:00', endTime: '10:00', enabled: true },
    { id: 'wd-3', label: '평일 3회차', startTime: '11:00', endTime: '13:00', enabled: true },
    { id: 'wd-4', label: '평일 4회차', startTime: '13:00', endTime: '15:00', enabled: true },
    { id: 'wd-5', label: '평일 5회차', startTime: '15:00', endTime: '17:00', enabled: true },
    { id: 'wd-6', label: '평일 6회차', startTime: '18:00', endTime: '20:00', enabled: true },
    { id: 'wd-7', label: '평일 7회차', startTime: '20:00', endTime: '22:00', enabled: true },
  ],
  weekendSlots: [
    { id: 'we-1', label: '주말 1회차', startTime: '07:00', endTime: '09:00', enabled: true },
    { id: 'we-2', label: '주말 2회차', startTime: '09:00', endTime: '11:00', enabled: true },
    { id: 'we-3', label: '주말 3회차', startTime: '12:00', endTime: '14:00', enabled: true },
    { id: 'we-4', label: '주말 4회차', startTime: '14:00', endTime: '16:00', enabled: true },
    { id: 'we-5', label: '주말 5회차', startTime: '16:00', endTime: '18:00', enabled: true },
    { id: 'we-6', label: '주말 6회차', startTime: '18:00', endTime: '20:00', enabled: true },
  ],
};

export const INITIAL_PORTAL_DATA: PortalAllState = {
  workSchedule: parseScheduleCsv(INITIAL_SCHEDULE_CSV),
  shiftRules: DEFAULT_SHIFT_TIME_RULES,
  courtDaily: parsedCourt.payload,
  facilityEvents: parseFacilityEventsCsv(facilityEventsCsv),
  tennisBroadcast: DEFAULT_TENNIS_BROADCAST,
  studentWorkers: parseStudentWorkersCsv(studentWorkersCsv),
  complaints: parseComplaintsCsv(complaintsCsv),
  trainingStatus: parseTrainingStatusCsv(trainingStatusCsv),
};

export const INITIAL_INSTRUCTOR_CONTACTS: InstructorContact[] =
  parsedCourt.instructorContacts;
