import { collection, query, where, getDocs, DocumentData } from "firebase/firestore";
import { db } from "@/firebase/firebase";
import { ProgramEntry, groupProgramsByCategory } from "./programUtils";

export interface CourseData {
  id: string;
  courseName?: string;
  name?: string;
  duration?: string;
  courseDuration?: string;
  durationText?: string;
  totalFees?: string | number;
  fee?: string | number;
  fees?: string | number;
  avgFee?: string | number;
  averageFee?: string | number;
  courseLevel?: "UG" | "PG";
  level?: string;
  seats?: string | number;
  seatCount?: string | number;
  capacity?: string | number;
  category?: string;
  description?: string;
  collegeName?: string;
  collegeId?: string;
  specialization?: string;
  programName?: string;
}

/**
 * Fetch courses from the courses collection by college name or ID
 * @param collegeName - Name of the college to filter courses
 * @param collegeId - ID of the college to filter courses
 * @returns Array of CourseData objects
 */
export async function fetchCoursesByCollege(collegeName?: string, collegeId?: string): Promise<CourseData[]> {
  try {
    const coursesRef = collection(db, "courses");
    let coursesQuery = query(coursesRef);
    
    // If collegeName is provided, try to filter by it
    if (collegeName) {
      coursesQuery = query(
        coursesRef,
        where("collegeName", "==", collegeName)
      );
    }
    
    // If collegeId is provided, try to filter by it
    if (collegeId) {
      coursesQuery = query(
        coursesRef,
        where("collegeId", "==", collegeId)
      );
    }
    
    const querySnapshot = await getDocs(coursesQuery);
    const courses: CourseData[] = [];
    
    querySnapshot.forEach((doc) => {
      const data = doc.data() as DocumentData;
      courses.push({
        id: doc.id,
        ...data
      } as CourseData);
    });
    
    return courses;
  } catch (error) {
    console.error("Error fetching courses by college:", error);
    return [];
  }
}

/**
 * Fetch all courses and filter them by college name or ID
 * This is a fallback method when direct filtering doesn't work
 * @param collegeName - Name of the college to filter courses
 * @param collegeId - ID of the college to filter courses
 * @returns Array of CourseData objects
 */
export async function fetchAndFilterCoursesByCollege(collegeName?: string, collegeId?: string): Promise<CourseData[]> {
  try {
    const coursesRef = collection(db, "courses");
    const querySnapshot = await getDocs(coursesRef);
    const courses: CourseData[] = [];
    
    querySnapshot.forEach((doc) => {
      const data = doc.data() as DocumentData;
      
      // Filter by college name or ID
      const matchesCollege = collegeName && (
        data.collegeName === collegeName ||
        data.name === collegeName ||
        data.instituteName === collegeName ||
        data.universityName === collegeName ||
        (data.collegeName && data.collegeName.toLowerCase().includes(collegeName.toLowerCase())) ||
        (collegeName && collegeName.toLowerCase().includes(data.collegeName?.toLowerCase() || ""))
      );
      
      const matchesId = collegeId && (
        data.collegeId === collegeId ||
        data.id === collegeId
      );
      
      if (matchesCollege || matchesId) {
        courses.push({
          id: doc.id,
          ...data
        } as CourseData);
      }
    });
    
    return courses;
  } catch (error) {
    console.error("Error fetching and filtering courses by college:", error);
    return [];
  }
}

/**
 * Convert CourseData objects to ProgramEntry format for compatibility with existing UI
 * @param courses - Array of CourseData objects
 * @returns Array of ProgramEntry objects
 */
export function convertCoursesToProgramEntries(courses: CourseData[]): ProgramEntry[] {
  return courses.map((course, index) => ({
    id: course.id || `course-${index}`,
    name: course.courseName || course.name || course.programName || course.specialization || "Unknown Course",
    category: course.category || "Programs",
    description: course.description,
    duration: getCourseDuration(course),
    seats: getCourseSeats(course),
    totalFees: getCourseFees(course),
    level: course.courseLevel || course.level
  }));
}

/**
 * Build program entries primarily from courses data, with college data as fallback
 * @param college - College data object
 * @param collegeCourses - Courses fetched from Firebase
 * @returns Array of ProgramEntry objects
 */
export function buildProgramsFromCoursesFirst(college: any, collegeCourses: CourseData[]): ProgramEntry[] {
  // If we have courses data, use it as primary source
  if (collegeCourses && collegeCourses.length > 0) {
    return convertCoursesToProgramEntries(collegeCourses);
  }
  
  // Fallback to existing college-based program building
  // Import and use the existing function
  const { buildProgramsFromCollege } = require("./programUtils");
  return buildProgramsFromCollege(college);
}

/**
 * Get course duration in a standardized format
 * @param course - Course data object
 * @returns Formatted duration string
 */
export function getCourseDuration(course: CourseData): string {
  const duration = course.duration || course.courseDuration || course.durationText;
  
  if (!duration) return "";
  
  if (typeof duration === 'number') {
    return duration === 1 ? "1 Year" : `${duration} Years`;
  }
  
  const durationStr = String(duration).trim();
  if (/^\d+$/.test(durationStr)) {
    const numeric = Number(durationStr);
    return numeric === 1 ? "1 Year" : `${numeric} Years`;
  }
  
  return durationStr;
}

/**
 * Get course fees in a standardized format
 * @param course - Course data object
 * @returns Formatted fees string
 */
export function getCourseFees(course: CourseData): string {
  const fees = course.totalFees || course.fee || course.fees || course.avgFee || course.averageFee;
  
  if (!fees) return "—";
  
  if (typeof fees === 'number') {
    return `₹${fees.toLocaleString("en-IN")}`;
  }
  
  const feesStr = String(fees).trim();
  if (!feesStr) return "—";
  
  // Try to extract numeric value and format it
  const numericValue = Number(feesStr.replace(/[^0-9.]/g, ""));
  if (!Number.isNaN(numericValue) && numericValue > 0) {
    return `₹${numericValue.toLocaleString("en-IN")}`;
  }
  
  return feesStr;
}

/**
 * Get course seats in a standardized format
 * @param course - Course data object
 * @returns Formatted seats string
 */
export function getCourseSeats(course: CourseData): string {
  const seats = course.seats || course.seatCount || course.capacity;
  
  if (!seats) return "—";
  
  if (typeof seats === 'number') {
    return seats.toString();
  }
  
  const seatsStr = String(seats).trim();
  if (!seatsStr) return "—";
  
  // Try to extract numeric value
  const numericValue = Number(seatsStr.replace(/[^0-9]/g, ""));
  if (!Number.isNaN(numericValue) && numericValue > 0) {
    return numericValue.toString();
  }
  
  return seatsStr;
}
