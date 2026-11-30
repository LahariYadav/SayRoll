import type {
  AssessmentTemplate,
  AttendanceMap,
  ClassGroup,
  MarksMap,
  ReviewNote,
} from '../types/register';

const CSE_B_STUDENTS = [
  { roll: 1, name: 'Aarav Sharma', team: 1 },
  { roll: 2, name: 'Sneha Nair', team: 7 },
  { roll: 3, name: 'Rohan Kulkarni', team: 1 },
  { roll: 4, name: 'Arjun Reddy', team: 2 },
  { roll: 5, name: 'Meera Iyer', team: 2 },
  { roll: 6, name: 'Aditya Joshi', team: 3 },
  { roll: 7, name: 'Kavya Deshmukh', team: 3 },
  { roll: 8, name: 'Siddharth Rao', team: 4 },
  { roll: 9, name: 'Ananya Chatterjee', team: 4 },
  { roll: 10, name: 'Pranav Patil', team: 5 },
  { roll: 11, name: 'Ishita Bose', team: 5 },
  { roll: 12, name: 'Nikhil Gupta', team: 6 },
  { roll: 13, name: 'Tanvi Saxena', team: 6 },
  { roll: 14, name: 'Vikramaditya Rao', team: 7 },
  { roll: 15, name: 'Divya Menon', team: 7 },
  { roll: 16, name: 'Harsh Vardhan', team: 8 },
  { roll: 17, name: 'Pooja Bhatia', team: 8 },
  { roll: 18, name: 'Kunal Bansal', team: 9 },
  { roll: 19, name: 'Karthik Verma', team: 9 },
  { roll: 20, name: 'Nandini Krishnan', team: 10 },
  { roll: 21, name: 'Devansh Mehta', team: 10 },
  { roll: 22, name: 'Shreya Pillai', team: 1 },
  { roll: 23, name: 'Manish Tiwari', team: 2 },
  { roll: 24, name: 'Riya Kapoor', team: 3 },
  { roll: 25, name: 'Saurabh Mishra', team: 4 },
  { roll: 26, name: 'Aishwarya Hegde', team: 5 },
  { roll: 27, name: 'Yashwant Gowda', team: 6 },
  { roll: 28, name: 'Bhavna Choudhary', team: 8 },
  { roll: 29, name: 'Varun Malhotra', team: 9 },
  { roll: 30, name: 'Neha Agarwal', team: 10 },
];

const CSE_A_STUDENTS = [
  { roll: 1, name: 'Abhinav Kulkarni', team: 1 },
  { roll: 2, name: 'Priya Subramanian', team: 1 },
  { roll: 3, name: 'Gaurav Singhal', team: 2 },
  { roll: 4, name: 'Sanya Mirza', team: 2 },
  { roll: 5, name: 'Vivek Nambiar', team: 3 },
  { roll: 6, name: 'Deepika Shenoy', team: 3 },
  { roll: 7, name: 'Rahul Deshpande', team: 4 },
  { roll: 8, name: 'Swati Sengupta', team: 4 },
  { roll: 9, name: 'Tushar Jain', team: 5 },
  { roll: 10, name: 'Lakshmi Narayanan', team: 5 },
  { roll: 11, name: 'Akash Pandey', team: 6 },
  { roll: 12, name: 'Kritika Malhotra', team: 6 },
  { roll: 13, name: 'Omkar Sawant', team: 7 },
  { roll: 14, name: 'Pallavi Bhosale', team: 7 },
  { roll: 15, name: 'Sandeep Kurian', team: 8 },
  { roll: 16, name: 'Aditi Srivastava', team: 8 },
  { roll: 17, name: 'Rajeshwari Naidu', team: 9 },
  { roll: 18, name: 'Mayank Tripathi', team: 9 },
  { roll: 19, name: 'Nidhi Chauhan', team: 10 },
  { roll: 20, name: 'Tarun Vyas', team: 10 },
  { roll: 21, name: 'Ankita Mohanty', team: 1 },
  { roll: 22, name: 'Chetan Prabhu', team: 2 },
  { roll: 23, name: 'Farhan Sheikh', team: 3 },
  { roll: 24, name: 'Gayatri Kamath', team: 4 },
  { roll: 25, name: 'Hemant Rathore', team: 5 },
  { roll: 26, name: 'Jhanvi Patel', team: 6 },
  { roll: 27, name: 'Keshav Murthy', team: 7 },
  { roll: 28, name: 'Madhuri Deshpande', team: 8 },
];

const CLASS_4B_STUDENTS = [
  { roll: 1, name: 'Anshuman Verma' },
  { roll: 2, name: 'Bhumika Nair' },
  { roll: 3, name: 'Chirag Sharma' },
  { roll: 4, name: 'Diya Krishnan' },
  { roll: 5, name: 'Eshan Reddy' },
  { roll: 6, name: 'Falguni Joshi' },
  { roll: 7, name: 'Gautam Patel' },
  { roll: 8, name: 'Hina Khan' },
  { roll: 9, name: 'Ira Kulkarni' },
  { roll: 10, name: 'Jai Deshmukh' },
  { roll: 11, name: 'Kiara Rao' },
  { roll: 12, name: 'Lakshya Gupta' },
  { roll: 13, name: 'Manya Bansal' },
  { roll: 14, name: 'Neel Iyer' },
  { roll: 15, name: 'Ojaswini Menon' },
  { roll: 16, name: 'Pari Saxena' },
  { roll: 17, name: 'Reyansh Bose' },
  { roll: 18, name: 'Saanvi Pillai' },
  { roll: 19, name: 'Tanishq Tiwari' },
  { roll: 20, name: 'Urvi Kapoor' },
  { roll: 21, name: 'Vihaan Mishra' },
  { roll: 22, name: 'Wafa Siddiqui' },
  { roll: 23, name: 'Yug Choudhary' },
  { roll: 24, name: 'Zoya Sheikh' },
  { roll: 25, name: 'Atharv Gowda' },
];

export const SEED_CLASSES: ClassGroup[] = [
  {
    id: 'cse-b',
    code: 'CSE-B',
    subject: 'Data Structures',
    displayName: 'CSE-B · Data Structures',
    students: CSE_B_STUDENTS,
    defaultTemplateId: 'internal-2',
  },
  {
    id: 'cse-a',
    code: 'CSE-A',
    subject: 'Data Structures',
    displayName: 'CSE-A · Data Structures',
    students: CSE_A_STUDENTS,
    defaultTemplateId: 'internal-2',
  },
  {
    id: '4b-maths',
    code: 'Class 4-B',
    subject: 'Mathematics',
    displayName: 'Class 4-B · Mathematics',
    students: CLASS_4B_STUDENTS,
    defaultTemplateId: 'unit-test-1',
  },
];

export const SEED_TEMPLATES: AssessmentTemplate[] = [
  {
    id: 'internal-2',
    name: 'Internal 2',
    sections: [
      {
        id: 'short-answers',
        label: 'Short Answers',
        maxMarks: 15,
        aliases: ['short answers', 'short answer', 'short', 'part a', 'section a'],
      },
      {
        id: 'long-answers',
        label: 'Long Answers',
        maxMarks: 25,
        aliases: ['long answers', 'long answer', 'long', 'part b', 'section b'],
      },
      {
        id: 'project-lab',
        label: 'Project / Lab',
        maxMarks: 60,
        aliases: ['project', 'lab', 'project lab', 'practical', 'part c', 'section c'],
      },
    ],
  },
  {
    id: 'internal-1',
    name: 'Internal 1',
    sections: [
      {
        id: 'quiz',
        label: 'Quiz',
        maxMarks: 10,
        aliases: ['quiz', 'mcq', 'objective', 'part a'],
      },
      {
        id: 'midterm',
        label: 'Written Exam',
        maxMarks: 40,
        aliases: ['written', 'written exam', 'midterm', 'theory', 'part b'],
      },
    ],
  },
  {
    id: 'unit-test-1',
    name: 'Unit Test 1',
    sections: [
      {
        id: 'mental-maths',
        label: 'Oral & Mental',
        maxMarks: 10,
        aliases: ['oral', 'mental', 'oral and mental', 'part a'],
      },
      {
        id: 'worksheet',
        label: 'Worksheet',
        maxMarks: 15,
        aliases: ['worksheet', 'written', 'part b'],
      },
    ],
  },
];

export function createSeedMarks(): Record<string, MarksMap> {
  // Keyed by `${classId}::${templateId}`
  return {
    'cse-b::internal-2': {
      1: { 'short-answers': 13, 'long-answers': 22, 'project-lab': 54 },
      3: { 'short-answers': 11, 'long-answers': 19, 'project-lab': 48 },
    },
    'cse-a::internal-2': {
      1: { 'short-answers': 14, 'long-answers': 21, 'project-lab': 52 },
      2: { 'short-answers': 12, 'long-answers': 24, 'project-lab': 55 },
    },
    '4b-maths::unit-test-1': {
      1: { 'mental-maths': 9, worksheet: 14 },
      2: { 'mental-maths': 8, worksheet: 13 },
    },
  };
}

export function createSeedAttendance(): Record<string, AttendanceMap> {
  // Keyed by `${classId}::${date}::${period}`
  const cseBNov27: AttendanceMap = {};
  for (const s of CSE_B_STUDENTS) {
    cseBNov27[s.roll] = s.roll === 19 ? 'absent' : 'present';
  }
  return {
    'cse-b::2026-11-27::2': cseBNov27,
  };
}

export const SEED_NOTES: ReviewNote[] = [
  {
    id: 'note-seed-1',
    classId: 'cse-b',
    teamNumber: 7,
    reviewNumber: 1,
    studentRolls: [2],
    studentNames: ['Sneha Nair'],
    text: 'Sneha prepared the problem statement and initial dataset schema for the binary tree visualizer.',
    date: '2026-11-05',
    status: 'official',
  },
  {
    id: 'note-seed-2',
    classId: 'cse-b',
    teamNumber: 7,
    reviewNumber: 2,
    studentRolls: [14, 15],
    studentNames: ['Vikramaditya Rao', 'Divya Menon'],
    text: 'Vikram demonstrated the prototype traversal module and Divya presented benchmark timings.',
    date: '2026-11-19',
    status: 'official',
  },
  {
    id: 'note-seed-3',
    classId: 'cse-b',
    teamNumber: 2,
    reviewNumber: 1,
    studentRolls: [4, 5],
    studentNames: ['Arjun Reddy', 'Meera Iyer'],
    text: 'Arjun and Meera finalized the graph shortest-path test cases.',
    date: '2026-11-06',
    status: 'official',
  },
];

export const DEFAULT_DATE = '2026-11-30';
export const DEFAULT_PERIOD = 1;
