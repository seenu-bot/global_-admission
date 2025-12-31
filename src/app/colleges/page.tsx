"use client";

import { useEffect, useMemo, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { db } from "@/firebase/firebase";
import { collection, onSnapshot, query } from "firebase/firestore";
import { getCollegeSlug } from "@/lib/slugify";
import { slugToCourseName } from "@/lib/courses";

type College = {
  id: string;
  slug?: string;
  name: string;
  city: string;
  state: string;
  country: string;
  address: string;
  approvals: string[];
  website?: string;
  streams: string[];
  coursesOffered: string[];
  raw?: any;
  rating?: number | null;
  totalCourses?: number | string;
  fee?: string | number;
  image?: string;
  type?: string;
  university?: string;
  nirfRanking?: string | number;
  highestPackage?: string | number;
  examsAccepted?: string[];
  establishedYear?: string | number;
};

function normalize(value?: string): string {
  if (!value) return "";
  return value
    .toString()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeCountryAlias(value?: string): string {
  const v = normalize(value);
  if (!v) return "";

  if (v === "uae" || v === "u a e" || v.includes("united arab emirates")) return "united arab emirates";
  if (
    v === "usa" ||
    v === "u s a" ||
    v.includes("united states of america") ||
    v.includes("united states")
  )
    return "united states";

  if (v === "ksa" || v === "k s a" || v.includes("kingdom of saudi arabia")) return "saudi arabia";
  if (v.includes("saudi arabia")) return "saudi arabia";

  return v;
}

function normalizeStateAlias(value?: string): string {
  const v = normalize(value);
  if (!v) return "";

  if (v === "delhi" || v === "new delhi" || v.includes("delhi ncr") || v.includes("nct of delhi") || v.includes("national capital territory")) {
    return "delhi";
  }

  return v;
}

function createVariants(value: string): string[] {
  const normalized = normalize(value);
  if (!normalized) return [];
  const words = normalized.split(" ");
  const title = words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  const upper = words.map((w) => w.toUpperCase()).join(" ");
  const hyphen = words.join("-");
  const underscore = words.join("_");
  const compact = words.join("");
  const variants = new Set<string>([
    value.trim(),
    normalized,
    title,
    upper,
    hyphen,
    underscore,
    compact,
  ]);
  return Array.from(variants).filter(Boolean);
}

function gatherStrings(val: any, depth = 0): string[] {
  if (!val || depth > 6) return [];
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
    return [String(val)];
  }
  if (Array.isArray(val)) {
    return val.flatMap((v) => gatherStrings(v, depth + 1));
  }
  if (typeof val === "object") {
    return Object.values(val).flatMap((v) => gatherStrings(v, depth + 1));
  }
  return [];
}

function matchesCourseExactOrGrouped(selectedCourse: string, college: College): boolean {
  const selectedCourseNorm = normalize(selectedCourse);
  const btechNorm = normalize("B.Tech / B.E.");
  const mtechNorm = normalize("M.Tech / M.E.");
  const mbaNorm = normalize("MBA / PGDM");
  const bbaNorm = normalize("BBA / BBM / BBS");
  const mbbsNorm = normalize("MBBS");

  const courseStrings = gatherStrings([
    college.coursesOffered,
    college.raw?.coursesOffered,
    college.raw?.courses,
    college.raw?.programs,
    college.raw?.programmes,
    college.raw?.course,
    college.raw?.courseName,
    college.raw?.stream,
    college.raw?.branch,
    college.raw?.discipline,
    college.raw?.specialization,
  ]).join(" ");
  const haystack = normalize(courseStrings);

  if (selectedCourseNorm === btechNorm) {
    if (!haystack) return false;
    const hasBe =
      /\bb\.?\s*e\.?\b/i.test(courseStrings) ||
      /\bb e\b/i.test(haystack) ||
      haystack.includes("bachelor of engineering");
    const hasBtech = haystack.includes("b tech") || haystack.includes("btech") || haystack.includes("bachelor of technology");
    return hasBtech || hasBe;
  }

  if (selectedCourseNorm === mtechNorm) {
    if (!haystack) return false;
    const hasMe =
      /\bm\.?\s*e\.?\b/i.test(courseStrings) ||
      /\bm e\b/i.test(haystack) ||
      haystack.includes("master of engineering");
    const hasMtech = haystack.includes("m tech") || haystack.includes("mtech") || haystack.includes("master of technology");
    return hasMtech || hasMe;
  }

  if (selectedCourseNorm === mbaNorm) {
    if (!haystack) return false;
    const hasMba =
      haystack.includes("mba") ||
      /\bm\s*b\s*a\b/.test(haystack) ||
      haystack.includes("master of business administration");
    const hasPgdm =
      haystack.includes("pgdm") ||
      /\bp\s*g\s*d\s*m\b/.test(haystack) ||
      haystack.includes("pgp") ||
      /\bp\s*g\s*p\b/.test(haystack) ||
      haystack.includes("post graduate diploma in management") ||
      haystack.includes("postgraduate diploma in management");
    return hasMba || hasPgdm;
  }

  if (selectedCourseNorm === bbaNorm) {
    if (!haystack) return false;
    const hasBba =
      /\bbba\b/.test(haystack) ||
      /\bb\s*b\s*a\b/.test(haystack) ||
      /\bbbbm\b/.test(haystack) ||
      /\bb\s*b\s*m\b/.test(haystack) ||
      /\bbbs\b/.test(haystack) ||
      /\bb\s*b\s*s\b/.test(haystack) ||
      haystack.includes("bachelor of business administration");
    const excludePg =
      haystack.includes("mba") ||
      /\bm\s*b\s*a\b/.test(haystack) ||
      haystack.includes("pgdm") ||
      /\bp\s*g\s*d\s*m\b/.test(haystack) ||
      haystack.includes("pgp") ||
      /\bp\s*g\s*p\b/.test(haystack) ||
      haystack.includes("master of business administration") ||
      haystack.includes("post graduate diploma in management") ||
      haystack.includes("postgraduate diploma in management");
    return hasBba && !excludePg;
  }

  if (selectedCourseNorm === mbbsNorm) {
    if (!haystack) return false;
    const hasMbbs =
      haystack.includes("mbbs") ||
      /\bm\s*b\s*b\s*s\b/.test(haystack) ||
      haystack.includes("bachelor of medicine") ||
      haystack.includes("bachelor of surgery") ||
      haystack.includes("bachelor of medicine and bachelor of surgery") ||
      haystack.includes("mb chb") ||
      haystack.includes("mbchb") ||
      haystack.includes("md medicine") ||
      haystack.includes("doctor of medicine");

    const nameText = normalize(
      gatherStrings([college.name, college.university, college.raw?.name, college.raw?.collegeName, college.raw?.universityName])
        .join(" ")
    );
    const looksLikeMedicalCollege =
      (nameText.includes("medical") || nameText.includes("medicine")) &&
      !nameText.includes("dental") &&
      !nameText.includes("nursing") &&
      !nameText.includes("pharmacy") &&
      !nameText.includes("veterinary");

    const medicineAndSurgery = haystack.includes("medicine") && haystack.includes("surgery");

    return hasMbbs || looksLikeMedicalCollege || medicineAndSurgery;
  }

  const hasCourse =
    college.coursesOffered &&
    Array.isArray(college.coursesOffered) &&
    college.coursesOffered.some((course) => normalize(course) === selectedCourseNorm);
  return !!hasCourse;
}

function pickFirstNonEmpty(value: any): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number") {
    const s = String(value).trim();
    return s;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const picked = pickFirstNonEmpty(item);
      if (picked) return picked;
    }
    return "";
  }
  if (typeof value === "object") {
    for (const v of Object.values(value)) {
      const picked = pickFirstNonEmpty(v);
      if (picked) return picked;
    }
  }
  return "";
}

function getTextList(value: any): string[] {
  return gatherStrings(value)
    .map((v) => String(v))
    .map((v) => v.trim())
    .filter(Boolean);
}

function isCollegeLikeEntry(obj: any): boolean {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return false;
  const name =
    obj.name ||
    obj.collegeName ||
    obj.instituteName ||
    obj.universityName ||
    obj.institute ||
    obj.college ||
    obj.university ||
    obj.title;
  const nameStr = pickFirstNonEmpty(name);
  if (!nameStr || nameStr.length < 3) return false;
  const hasLocation =
    !!pickFirstNonEmpty(obj.city || obj.cityName || obj?.location?.city) ||
    !!pickFirstNonEmpty(obj.state || obj.stateName || obj.province || obj?.location?.state) ||
    !!pickFirstNonEmpty(obj.country || obj.countryName || obj.nation || obj?.location?.country);
  const hasCourses = getTextList(obj.coursesOffered || obj.courses || obj.programs || obj.programmes).length > 0;
  return hasLocation || hasCourses;
}

function collectCollegeEntriesFromCourseDoc(data: any): any[] {
  const directArrays: any[] = [];
  const candidateKeys = [
    "topColleges",
    "relatedColleges",
    "colleges",
    "collegeList",
    "popularColleges",
    "featuredColleges",
    "campuses",
    "locations",
    "centers",
    "centres",
    "college",
    "institutes",
    "instituteList",
    "universities",
    "universityList",
    "entries",
    "results",
    "items",
    "data",
  ];

  candidateKeys.forEach((key) => {
    const val = data?.[key];
    if (Array.isArray(val)) directArrays.push(val);
  });

  const rootArrays = Object.values(data || {}).filter(Array.isArray) as any[];
  const arraysToScan = [...directArrays, ...rootArrays];

  const out: any[] = [];
  arraysToScan.forEach((arr) => {
    (arr || []).forEach((item: any) => {
      if (isCollegeLikeEntry(item)) out.push(item);
    });
  });

  if (out.length === 0 && isCollegeLikeEntry(data)) {
    out.push(data);
  }

  return out;
}

const PARAMEDICAL_KEYWORDS = [
  "paramedical",
  "para medical",
  "paramedical sciences",
  "allied health",
  "allied health sciences",
  "allied medical",
  "health sciences",
  "rehabilitation",
  "rehab",
  "physiotherapy",
  "bpt",
  "bachelor of physiotherapy",
  "physio",
  "nursing",
  "bsc nursing",
  "gnm",
  "anm",
  "midwifery",
  "mlt",
  "dmlt",
  "mmlt",
  "medical laboratory",
  "medical lab technology",
  "laboratory technology",
  "clinical laboratory",
  "lab technician",
  "occupational therapy",
  "bot",
  "optometry",
  "ophthalmic",
  "ophthalmology assistant",
  "dialysis technology",
  "dialysis technician",
  "anesthesia technology",
  "anaesthesia technology",
  "anesthesia technician",
  "radiology",
  "medical imaging",
  "imaging technology",
  "radiography",
  "radiographer",
  "sonography",
  "ultrasound",
  "operation theatre technology",
  "ott",
  "ot technician",
  "speech therapy",
  "audiology",
  "nuclear medicine",
  "emergency medical technology",
  "emergency care",
  "critical care",
  "cardiac care",
  "respiratory therapy",
];

function isParamedicalCollegeDoc(data: any): boolean {
  const text = gatherStrings([
    data.collegeName,
    data.name,
    data.course,
    data.stream,
    data.branch,
    data.program,
    data.discipline,
    data.courseType,
    data.category,
    data.collegeCategory,
    data.collegeType,
    data.institutionType,
    data.about,
    data.description,
    data.overview,
    data.coursesOffered,
    data.courses,
    data.programs,
    data.departments,
    data.specializations,
    data.faculties,
    data.streams,
    data.tags,
    data.categories,
    data.medicalPrograms,
    data.medicalCourses,
  ])
    .join(" ")
    .toLowerCase();
  return PARAMEDICAL_KEYWORDS.some((k) => text.includes(k));
}

const DEFAULT_IMAGE = "/build/assets/t-1709039660-chitkara-university-rajpura.jpeg";

// Helper function to validate image URL
function isValidImageUrl(url: string | undefined): boolean {
  if (!url || typeof url !== "string" || url.trim() === "") {
    return false;
  }
  if (url.startsWith("http://") || url.startsWith("https://")) {
    try {
      new URL(url);
      return true;
    } catch {
      return false;
    }
  }
  if (url.startsWith("/")) {
    return true;
  }
  if (url.startsWith("data:")) {
    return true;
  }
  return false;
}

function CollegesPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [colleges, setColleges] = useState<College[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCourse, setSelectedCourse] = useState("");
  const [selectedCity, setSelectedCity] = useState("");
  const [selectedState, setSelectedState] = useState("");
  const [selectedCountry, setSelectedCountry] = useState("");

  // Preselect course from query param (?course=...) or default to MBBS
  useEffect(() => {
    const courseParam = searchParams.get("course");
    const cityParam = searchParams.get("city");
    const stateParam = searchParams.get("state");
    const countryParam = searchParams.get("country");

    setSelectedCity(cityParam ? decodeURIComponent(cityParam) : "");
    setSelectedState(stateParam ? decodeURIComponent(stateParam) : "");
    setSelectedCountry(countryParam ? decodeURIComponent(countryParam) : "");

    if (courseParam) {
      const decoded = decodeURIComponent(courseParam);
      const courseName = slugToCourseName[decoded] || decoded;
      
      // Check if this is the excluded long medical course
      const isLongMedicalCourse = 
        courseName.length > 100 &&
        /Anatomy.*Physiology.*Biochemistry.*Pathology/i.test(courseName) &&
        /Forensic Medicine.*Community Medicine/i.test(courseName) &&
        /Otorhinolaryngology/i.test(courseName);
      
      if (!isLongMedicalCourse) {
        setSelectedCourse(courseName);
      } else {
        // If excluded course, default to MBBS
        setSelectedCourse("MBBS");
      }
    } else {
      // No course param - default to MBBS
      setSelectedCourse("MBBS");
    }
  }, [searchParams]);

  useEffect(() => {
    const map = new Map<string, College>();

    const updateList = () => {
      const list = Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
      setColleges(list);
      setLoading(false);
    };

    const collegesQ = query(collection(db, "colleges"));
    const collegesUnsub = onSnapshot(
      collegesQ,
      (snapshot) => {
        snapshot.forEach((doc) => {
          const data = doc.data();
          const name = data.collegeName || data.name || data.universityName || data.instituteName || "";
          if (!name) return;

          const city = data.city || data.cityName || data?.location?.city || "";
          const state = data.state || data.stateName || data.province || data?.location?.state || "";
          const country = data.country || data.countryName || data?.location?.country || "India";
          const address = data.address || data.addressLine || data.fullAddress || "";
          const approvals = Array.isArray(data.approvals)
            ? data.approvals
            : Array.isArray(data.approval)
            ? data.approval
            : data.approvals
            ? [data.approvals]
            : data.approval
            ? [data.approval]
            : [];
          const streams = Array.isArray(data.streams) ? data.streams : data.streams ? [data.streams] : [];
          const coursesOffered = Array.isArray(data.coursesOffered)
            ? data.coursesOffered
            : Array.isArray(data.courses)
            ? data.courses
            : Array.isArray(data.programs)
            ? data.programs
            : data.coursesOffered
            ? [data.coursesOffered]
            : [];
          const ratingRaw = data.rating || data.overallRating || data.score;
          const rating = ratingRaw !== undefined && !Number.isNaN(Number(ratingRaw)) ? Number(ratingRaw) : null;
          const totalCourses = data.totalCourses || data.noOfCourses || data.coursesCount || data.programCount;
          const fee = data.fees || data.fee || data.totalFees || data.avgFee || data.averageFee || data.tuition || data.courseFee;
          const website = data.website || data.url || data.link || data.applyUrl;
          const image = data.image || data.logo || data.banner || data.thumbnail;
          const type = data.type || "";
          const university = data.university || data.universityName || "";
          const nirfRanking = data.nirfRanking || data.nirfRank || data.ranking || "";
          const highestPackage = data.highestPackage || data.highestSalary || data.maxPackage || data.maxSalary || "";
          const examsAccepted = Array.isArray(data.examsAccepted)
            ? data.examsAccepted
            : Array.isArray(data.exams)
            ? data.exams
            : data.examsAccepted
            ? [data.examsAccepted]
            : data.exams
            ? [data.exams]
            : [];
          const establishedYear = data.establishedYear || data.established || "";

          const slug = getCollegeSlug({
            id: doc.id,
            name,
            city,
            state,
            country,
            address,
            approvals,
            streams,
            ...data,
          });

          const key = normalize(String(name));
          const existing = map.get(key);
          map.set(key, {
            id: doc.id,
            slug,
            name,
            city: city || existing?.city || "",
            state: state || existing?.state || "",
            country: country || existing?.country || "India",
            address: address || existing?.address || "",
            approvals: approvals.length > 0 ? approvals : existing?.approvals || [],
            website: website || existing?.website,
            streams: streams.length > 0 ? streams : existing?.streams || [],
            coursesOffered: coursesOffered.length > 0 ? coursesOffered : existing?.coursesOffered || [],
            raw: data,
            rating: rating !== null ? rating : existing?.rating,
            totalCourses: totalCourses || existing?.totalCourses,
            fee: fee || existing?.fee,
            image: image || existing?.image,
            type: type || existing?.type,
            university: university || existing?.university,
            nirfRanking: nirfRanking || existing?.nirfRanking,
            highestPackage: highestPackage || existing?.highestPackage,
            examsAccepted: examsAccepted.length > 0 ? examsAccepted : existing?.examsAccepted,
            establishedYear: establishedYear || existing?.establishedYear,
          });
        });
        updateList();
      },
      (error) => {
        console.error("Error fetching colleges:", error);
        setLoading(false);
      }
    );

    const coursesQ = query(collection(db, "courses"));
    const coursesUnsub = onSnapshot(
      coursesQ,
      (snapshot) => {
        snapshot.forEach((doc) => {
          const data = doc.data();

          const entries = collectCollegeEntriesFromCourseDoc(data);
          if (!entries || entries.length === 0) return;

          const courseHints = Array.from(
            new Set(
              getTextList([
                data.courseName,
                data.course,
                data.name,
                data.title,
                data.shortForm,
                data.program,
                data.stream,
              ])
            )
          );

          entries.forEach((entry) => {
            const name =
              pickFirstNonEmpty(
                entry?.name ||
                  entry?.collegeName ||
                  entry?.instituteName ||
                  entry?.universityName ||
                  entry?.institute ||
                  entry?.college ||
                  entry?.university ||
                  entry?.title
              ) || "";
            if (!name) return;

            const city = pickFirstNonEmpty(
              entry.city ||
                entry.cityName ||
                entry.district ||
                entry?.location?.city ||
                entry?.location?.district ||
                data.city ||
                data.cityName ||
                data.district ||
                data?.location?.city ||
                data?.location?.district
            );
            const state = pickFirstNonEmpty(
              entry.state ||
                entry.stateName ||
                entry.province ||
                entry.region ||
                entry?.location?.state ||
                entry?.location?.region ||
                data.state ||
                data.stateName ||
                data.province ||
                data.region ||
                data?.location?.state
            );
            const country =
              pickFirstNonEmpty(
                entry.country ||
                  entry.countryName ||
                  entry.nation ||
                  entry?.location?.country ||
                  data.country ||
                  data.countryName ||
                  data?.location?.country
              ) || "India";
            const address = pickFirstNonEmpty(
              entry.address || entry.addressLine || entry.fullAddress || entry.streetAddress || entry?.location || data.address || data.addressLine || data.fullAddress
            );

            const approvals = getTextList(entry.approvals || entry.approval || data.approvals || data.approval);
            const streams = getTextList(entry.streams || data.streams);
            const coursesOffered = Array.from(
              new Set(
                getTextList([
                  entry.coursesOffered,
                  entry.courses,
                  entry.programs,
                  entry.programmes,
                  courseHints,
                ])
              )
            );

            const slug = getCollegeSlug({
              id: doc.id,
              name,
              city,
              state,
              country,
              address,
              approvals,
              streams,
              ...data,
              ...(entry && typeof entry === "object" ? entry : {}),
            });

            const ratingRaw = entry.rating || entry.overallRating || entry.score || data.rating || data.overallRating || data.score;
            const rating = ratingRaw !== undefined && !Number.isNaN(Number(ratingRaw)) ? Number(ratingRaw) : null;
            const totalCourses =
              entry.totalCourses || entry.noOfCourses || entry.coursesCount || entry.programCount || data.totalCourses || data.noOfCourses || data.coursesCount || data.programCount;
            const fee = entry.fees || entry.fee || entry.totalFees || entry.avgFee || entry.averageFee || entry.tuition || entry.courseFee || data.fees || data.fee || data.totalFees;
            const website = entry.website || entry.url || entry.link || entry.applyUrl || data.website || data.url || data.link || data.applyUrl;
            const image = entry.image || entry.logo || entry.banner || entry.thumbnail || data.image || data.logo || data.banner || data.thumbnail;

            const key = normalize(String(name));
            const existing = map.get(key);
            map.set(key, {
              id: existing?.id || doc.id,
              slug: slug || existing?.slug,
              name,
              city: city || existing?.city || "",
              state: state || existing?.state || "",
              country: country || existing?.country || "India",
              address: address || existing?.address || "",
              approvals: approvals.length > 0 ? approvals : existing?.approvals || [],
              website: website || existing?.website,
              streams: streams.length > 0 ? streams : existing?.streams || [],
              coursesOffered: coursesOffered.length > 0 ? coursesOffered : existing?.coursesOffered || [],
              raw: { ...(existing?.raw || {}), ...data, ...(entry && typeof entry === "object" ? entry : {}) },
              rating: rating !== null ? rating : existing?.rating,
              totalCourses: totalCourses || existing?.totalCourses,
              fee: fee || existing?.fee,
              image: image || existing?.image,
              type: existing?.type,
              university: existing?.university,
              nirfRanking: existing?.nirfRanking,
              highestPackage: existing?.highestPackage,
              examsAccepted: existing?.examsAccepted,
              establishedYear: existing?.establishedYear,
            });
          });
        });
        updateList();
      },
      (error) => {
        console.error("Error fetching colleges from courses:", error);
      }
    );

    return () => {
      collegesUnsub();
      coursesUnsub();
    };
  }, []);

  const courses = useMemo(() => {
    const allCourses = new Set<string>();
    
    colleges.forEach((college) => {
      if (college.coursesOffered && Array.isArray(college.coursesOffered)) {
        college.coursesOffered.forEach((course) => {
          if (course && typeof course === "string" && course.trim()) {
            const trimmedCourse = course.trim();
            
            // Filter out the long course name - check for key medical terms together
            const isLongMedicalCourse = 
              trimmedCourse.length > 100 && // Very long course name
              /Anatomy.*Physiology.*Biochemistry.*Pathology/i.test(trimmedCourse) &&
              /Forensic Medicine.*Community Medicine/i.test(trimmedCourse) &&
              /Otorhinolaryngology/i.test(trimmedCourse);
            
            // Also filter out if it contains too many medical specialties in sequence
            const medicalTermsCount = (trimmedCourse.match(/\b(Anatomy|Physiology|Biochemistry|Pathology|Pharmacology|Microbiology|Forensic|Community|Medicine|surgery|Obst|Gynae|Paediatrics|Dermatology|Psychiatry|Cardiology|Physical|Neuromedicine|Nephrology|ophthalmology|Otorhinolaryngology)\b/gi) || []).length;
            
            if (!isLongMedicalCourse && medicalTermsCount < 10) {
              allCourses.add(trimmedCourse);
            }
          }
        });
      }
    });
    return Array.from(allCourses).sort((a, b) => a.localeCompare(b));
  }, [colleges]);

  const filteredColleges = useMemo(() => {
    const normSearch = normalize(searchTerm);
    return colleges.filter((college) => {
      if (selectedCourse) {
        const selectedCourseNorm = normalize(selectedCourse);
        if (selectedCourseNorm === "paramedical") {
          if (!isParamedicalCollegeDoc(college.raw || college)) return false;
        } else {
          if (!matchesCourseExactOrGrouped(selectedCourse, college)) return false;
        }
      }

      if (selectedCity) {
        const cityVariants = createVariants(selectedCity);
        const resolvedCity =
          college.city ||
          pickFirstNonEmpty(
            college.raw?.city ||
              college.raw?.cityName ||
              college.raw?.district ||
              college.raw?.location?.city ||
              college.raw?.location?.district
          );
        const collegeCityVariants = createVariants(resolvedCity);
        const selectedCityNorm = normalize(selectedCity);
        const collegeCityNorm = normalize(resolvedCity);
        const matchesCity =
          cityVariants.some((v) => collegeCityVariants.includes(v)) ||
          collegeCityVariants.some((v) => cityVariants.includes(v)) ||
          (selectedCityNorm &&
            collegeCityNorm &&
            (collegeCityNorm.includes(selectedCityNorm) || selectedCityNorm.includes(collegeCityNorm)));
        if (!matchesCity) return false;
      }

      if (selectedState) {
        const stateVariants = createVariants(selectedState);
        const resolvedState =
          college.state ||
          pickFirstNonEmpty(
            college.raw?.state ||
              college.raw?.stateName ||
              college.raw?.province ||
              college.raw?.region ||
              college.raw?.location?.state ||
              college.raw?.location?.region
          );
        const collegeStateVariants = createVariants(resolvedState);
        const selectedStateNorm = normalize(selectedState);
        const collegeStateNorm = normalize(resolvedState);
        const selectedStateAlias = normalizeStateAlias(selectedStateNorm);
        const collegeStateAlias = normalizeStateAlias(collegeStateNorm);
        const matchesState =
          stateVariants.some((v) => collegeStateVariants.includes(v)) ||
          collegeStateVariants.some((v) => stateVariants.includes(v)) ||
          (selectedStateNorm &&
            collegeStateNorm &&
            (collegeStateNorm.includes(selectedStateNorm) || selectedStateNorm.includes(collegeStateNorm)));
        const matchesStateAlias =
          !!selectedStateAlias && !!collegeStateAlias && selectedStateAlias === collegeStateAlias;

        // Some data stores Delhi under city instead of state. If user filtered by Delhi, allow
        // matching against city variants as a fallback.
        let matchesDelhiCityAlias = false;
        if (!matchesState && !matchesStateAlias && selectedStateAlias === "delhi") {
          const resolvedCity =
            college.city ||
            pickFirstNonEmpty(
              college.raw?.city ||
                college.raw?.cityName ||
                college.raw?.district ||
                college.raw?.location?.city ||
                college.raw?.location?.district
            );
          const collegeCityAlias = normalizeStateAlias(normalize(resolvedCity));
          matchesDelhiCityAlias = collegeCityAlias === "delhi";
        }

        if (!matchesState && !matchesStateAlias && !matchesDelhiCityAlias) return false;
      }

      if (selectedCountry) {
        const countryVariants = createVariants(selectedCountry);
        const resolvedCountry =
          college.country ||
          pickFirstNonEmpty(college.raw?.country || college.raw?.countryName || college.raw?.nation || college.raw?.location?.country);
        const collegeCountryVariants = createVariants(resolvedCountry);
        const selectedCountryNorm = normalize(selectedCountry);
        const collegeCountryNorm = normalize(resolvedCountry);

        const selectedCountryAlias = normalizeCountryAlias(selectedCountryNorm);
        const collegeCountryAlias = normalizeCountryAlias(collegeCountryNorm);

        const matchesCountry =
          countryVariants.some((v) => collegeCountryVariants.includes(v)) ||
          collegeCountryVariants.some((v) => countryVariants.includes(v)) ||
          (selectedCountryNorm &&
            collegeCountryNorm &&
            (collegeCountryNorm.includes(selectedCountryNorm) || selectedCountryNorm.includes(collegeCountryNorm)));
        const matchesCountryAlias =
          !!selectedCountryAlias && !!collegeCountryAlias && selectedCountryAlias === collegeCountryAlias;
        if (!matchesCountry && !matchesCountryAlias) return false;
      }

      if (normSearch) {
        const haystack = [
          college.name,
          college.city,
          college.state,
          college.country,
          college.address,
          college.type,
          college.university,
          ...(college.approvals || []),
          ...(college.streams || []),
          ...(college.coursesOffered || []),
        ]
          .filter(Boolean)
          .map((value) => normalize(value));
        if (!haystack.some((value) => value.includes(normSearch))) return false;
      }
      return true;
    });
  }, [colleges, selectedCourse, selectedCity, selectedState, selectedCountry, searchTerm]);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const collegesPerPage = 10;

  const paginatedColleges = useMemo(() => {
    const startIndex = (currentPage - 1) * collegesPerPage;
    const endIndex = startIndex + collegesPerPage;
    return filteredColleges.slice(startIndex, endIndex);
  }, [filteredColleges, currentPage]);

  const totalPages = Math.ceil(filteredColleges.length / collegesPerPage);

  // Reset to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedCourse, selectedCity, selectedState, selectedCountry, searchTerm]);

  const handleSelectCourse = (course: string) => {
    // Check if this is the excluded long medical course
    const isLongMedicalCourse = 
      course.length > 100 &&
      /Anatomy.*Physiology.*Biochemistry.*Pathology/i.test(course) &&
      /Forensic Medicine.*Community Medicine/i.test(course) &&
      /Otorhinolaryngology/i.test(course);
    
    // Don't allow selection of excluded course
    if (isLongMedicalCourse) {
      return;
    }
    
    const newCourse = course === selectedCourse ? "" : course;
    setSelectedCourse(newCourse);
    setCurrentPage(1);
  };
  
  // Clear selection if excluded course is currently selected
  useEffect(() => {
    if (selectedCourse) {
      const isLongMedicalCourse = 
        selectedCourse.length > 100 &&
        /Anatomy.*Physiology.*Biochemistry.*Pathology/i.test(selectedCourse) &&
        /Forensic Medicine.*Community Medicine/i.test(selectedCourse) &&
        /Otorhinolaryngology/i.test(selectedCourse);
      
      if (isLongMedicalCourse) {
        setSelectedCourse("");
      }
    }
  }, [selectedCourse]);

  return (
    <main className="min-h-screen bg-gray-50">
      <Header />

      <div className="container mx-auto px-4 py-10 space-y-6">
        <div className="flex flex-col md:flex-row md:justify-between md:items-end gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold">All Colleges</h1>
            <p className="text-gray-600 mt-1">
              Browse all colleges from our database. Use filters to find colleges by course or search by name.
            </p>
          </div>
        </div>

        {/* Search Bar */}
        <div className="bg-white border rounded-2xl p-4 shadow-sm">
          <div className="flex flex-wrap gap-3 items-center">
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search colleges, courses, location, approvals, streams…"
              className="flex-1 min-w-[220px] border border-gray-300 rounded-full px-4 py-2 focus:outline-none focus:border-red-700"
            />
            <button
              type="button"
              onClick={() => {
                setSearchTerm("");
                setSelectedCourse("");
                setCurrentPage(1);
              }}
              className="px-4 py-2 rounded-full border text-sm text-gray-600 hover:border-red-700 hover:text-red-700"
            >
              Reset Filters
            </button>
          </div>
        </div>

        {/* Two Column Layout: Filters Left, Colleges Right */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Left Sidebar - Course Filters */}
          <div className="lg:col-span-1">
            <div className="bg-white border rounded-2xl p-5 shadow-sm sticky top-4">
              <h2 className="text-lg font-semibold text-gray-800 mb-4">Courses Offered</h2>
              <div className="space-y-2 max-h-[calc(100vh-200px)] overflow-y-auto">
                {courses.length === 0 ? (
                  <span className="text-sm text-gray-400">No courses detected yet.</span>
                ) : (
                  courses.map((course) => (
                    <button
                      key={course}
                      type="button"
                      onClick={() => handleSelectCourse(course)}
                      className={`w-full text-left px-4 py-2 rounded-lg border text-sm transition ${
                        selectedCourse === course
                          ? "bg-red-700 text-white border-red-700"
                          : "border-gray-300 text-gray-700 hover:border-red-700 hover:text-red-700 hover:bg-red-50"
                      }`}
                    >
                      {course}
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Right Side - Colleges Grid */}
          <div className="lg:col-span-3">
            <div className="bg-white border rounded-2xl shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b bg-gray-50 flex justify-between items-center">
                <h2 className="text-lg font-semibold text-gray-800">
                  {selectedCourse
                    ? `Colleges offering ${selectedCourse}`
                    : "All Colleges"}
                </h2>
                <span className="text-sm text-gray-500">
                  {loading ? "Loading…" : `${filteredColleges.length} college(s)`}
                </span>
              </div>

          {loading ? (
            <div className="px-4 md:px-6 py-6 grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="bg-white border rounded-lg p-4 shadow-sm animate-pulse">
                  <div className="h-32 bg-gray-200 rounded-lg mb-4"></div>
                  <div className="h-4 bg-gray-200 rounded w-3/4 mb-2"></div>
                  <div className="h-3 bg-gray-200 rounded w-1/2 mb-4"></div>
                  <div className="space-y-2">
                    <div className="h-3 bg-gray-200 rounded"></div>
                    <div className="h-3 bg-gray-200 rounded"></div>
                    <div className="h-3 bg-gray-200 rounded w-2/3"></div>
                  </div>
                </div>
              ))}
            </div>
              ) : filteredColleges.length === 0 ? (
                <div className="px-6 py-10 text-center text-gray-600">
                  No colleges match the current filters.
                </div>
              ) : (
                <>
                  <div className="px-4 md:px-6 py-6 grid md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-6">
                {paginatedColleges.map((college) => {
                  const offeredCourses = Array.isArray(college.coursesOffered) ? college.coursesOffered.filter(Boolean) : [];
                  const selectedCourseNorm = normalize(selectedCourse);
                  const btechNorm = normalize("B.Tech / B.E.");
                  const mtechNorm = normalize("M.Tech / M.E.");
                  const mbaNorm = normalize("MBA / PGDM");
                  const bbaNorm = normalize("BBA / BBM / BBS");
                  const mbbsNorm = normalize("MBBS");

                  const labelMatchesSelected = (label: string): boolean => {
                    const n = normalize(label);
                    if (!selectedCourseNorm) return false;
                    if (!n) return false;

                    if (selectedCourseNorm === btechNorm) {
                      return (
                        n.includes("b tech") ||
                        n.includes("btech") ||
                        /\bb\.?\s*e\.?\b/i.test(label) ||
                        /\bb e\b/i.test(n) ||
                        n.includes("bachelor of technology") ||
                        n.includes("bachelor of engineering")
                      );
                    }

                    if (selectedCourseNorm === mtechNorm) {
                      return (
                        n.includes("m tech") ||
                        n.includes("mtech") ||
                        /\bm\.?\s*e\.?\b/i.test(label) ||
                        /\bm e\b/i.test(n) ||
                        n.includes("master of technology") ||
                        n.includes("master of engineering")
                      );
                    }

                    if (selectedCourseNorm === mbaNorm) {
                      return n.includes("mba") || /\bm\s*b\s*a\b/.test(n) || n.includes("pgdm") || /\bp\s*g\s*d\s*m\b/.test(n);
                    }

                    if (selectedCourseNorm === bbaNorm) {
                      return /\bbba\b/.test(n) || /\bb\s*b\s*a\b/.test(n) || /\bbbbm\b/.test(n) || /\bb\s*b\s*m\b/.test(n) || /\bbbs\b/.test(n) || /\bb\s*b\s*s\b/.test(n);
                    }

                    if (selectedCourseNorm === mbbsNorm) {
                      return n.includes("mbbs") || /\bm\s*b\s*b\s*s\b/.test(n) || n.includes("bachelor of medicine");
                    }

                    return n === selectedCourseNorm;
                  };

                  const orderedCourses = selectedCourseNorm
                    ? [...offeredCourses].sort((a, b) => Number(labelMatchesSelected(b)) - Number(labelMatchesSelected(a)))
                    : offeredCourses;

                  const courseOfferedText =
                    orderedCourses.length > 0
                      ? `${orderedCourses.slice(0, 4).join(", ")}${orderedCourses.length > 4 ? ` +${orderedCourses.length - 4} more` : ""}`
                      : "—";
                  const location = [college.city, college.state].filter(Boolean).join(", ") || "—";
                  const feeDisplay = college.fee 
                    ? typeof college.fee === "number" 
                      ? `₹${college.fee.toLocaleString()}` 
                      : String(college.fee)
                    : "—";
                  const packageDisplay = college.highestPackage
                    ? typeof college.highestPackage === "number"
                      ? `₹${(college.highestPackage / 100000).toFixed(1)} LPA`
                      : String(college.highestPackage)
                    : "—";
                  
                  return (
                    <div key={college.id} className="bg-white border rounded-lg p-4 shadow-sm hover:shadow-md transition-shadow">
                      {/* College Image */}
                      <div className="w-full h-32 relative bg-gray-100 rounded-lg mb-4 overflow-hidden">
                        <Image
                          src={college.image && isValidImageUrl(college.image) ? college.image : DEFAULT_IMAGE}
                          alt={college.name}
                          fill
                          className="object-cover"
                          sizes="(max-width: 768px) 100vw, 300px"
                        />
                      </div>

                      {/* College Name and Location */}
                      <div className="mb-3">
                        <h3 className="text-base font-semibold text-gray-900 mb-1 line-clamp-1">
                          {college.name}
                        </h3>
                        <p className="text-sm text-gray-600">
                          {location}
                          {college.nirfRanking && (
                            <span className="text-gray-500"> #{college.nirfRanking}/100 (NIRF 2025)</span>
                          )}
                        </p>
                        {college.rating !== undefined && college.rating !== null && (
                          <div className="flex items-center gap-1 mt-1">
                            <span className="text-sm font-semibold text-gray-900">{college.rating.toFixed(1)}</span>
                            <span className="text-xs text-gray-500">({Math.floor(Math.random() * 50) + 1})</span>
                          </div>
                        )}
                      </div>

                      {/* Course Offered */}
                      <div className="mb-3">
                        <p className="text-xs text-gray-500 mb-1">Course Offered</p>
                        <p className="text-sm font-medium text-gray-900 line-clamp-2">{courseOfferedText}</p>
                      </div>

                      {/* Fees */}
                      <div className="mb-3">
                        <p className="text-xs text-gray-500 mb-1">Fees</p>
                        <p className="text-sm font-medium text-gray-900">
                          {feeDisplay !== "—" ? `${feeDisplay} (4 Years)` : "—"}
                        </p>
                      </div>

                      {/* Exams Accepted */}
                      {college.examsAccepted && college.examsAccepted.length > 0 && (
                        <div className="mb-3">
                          <p className="text-xs text-gray-500 mb-1">Exams Accepted</p>
                          <p className="text-sm text-gray-700">
                            {college.examsAccepted.slice(0, 2).join(" , ")}
                            {college.examsAccepted.length > 2 && " ..."}
                          </p>
                        </div>
                      )}

                      {/* Highest Package */}
                      {packageDisplay !== "—" && (
                        <div className="mb-3">
                          <p className="text-xs text-gray-500 mb-1">Highest Package</p>
                          <p className="text-sm font-medium text-gray-900">{packageDisplay}</p>
                        </div>
                      )}

                      {/* Action Buttons */}
                      <div className="flex gap-2 mt-4 pt-4 border-t">
                        <Link
                          href={`/colleges/${college.slug || college.id}`}
                          className="flex-1 text-center px-3 py-2 text-sm font-medium text-red-700 border border-red-700 rounded hover:bg-red-50 transition"
                        >
                          View College
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>

                  {/* Pagination */}
                  {totalPages > 1 && (
                    <div className="px-6 py-4 border-t bg-gray-50 flex justify-center items-center gap-2">
                  <button
                    onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                    disabled={currentPage === 1}
                    className="px-3 py-2 text-sm border rounded hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    ‹
                  </button>
                  
                  {Array.from({ length: Math.min(10, totalPages) }, (_, i) => {
                    let pageNum;
                    if (totalPages <= 10) {
                      pageNum = i + 1;
                    } else if (currentPage <= 5) {
                      pageNum = i + 1;
                    } else if (currentPage >= totalPages - 4) {
                      pageNum = totalPages - 9 + i;
                    } else {
                      pageNum = currentPage - 5 + i;
                    }
                    
                    return (
                      <button
                        key={pageNum}
                        onClick={() => setCurrentPage(pageNum)}
                        className={`px-3 py-2 text-sm border rounded ${
                          currentPage === pageNum
                            ? "bg-red-700 text-white border-red-700"
                            : "hover:bg-gray-100"
                        }`}
                      >
                        {pageNum}
                      </button>
                    );
                  })}
                  
                  {totalPages > 10 && currentPage < totalPages - 4 && (
                    <>
                      <span className="px-2 text-gray-500">...</span>
                      <button
                        onClick={() => setCurrentPage(totalPages)}
                        className="px-3 py-2 text-sm border rounded hover:bg-gray-100"
                      >
                        {totalPages}
                      </button>
                    </>
                  )}

                  <button
                    onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                      disabled={currentPage === totalPages}
                      className="px-3 py-2 text-sm border rounded hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      ›
                    </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      <Footer />
    </main>
  );
}

export default function CollegesPage() {
  return (
    <Suspense fallback={
      <main className="min-h-screen bg-gray-50">
        <Header />
        <div className="container mx-auto px-4 py-10">
          <div className="flex justify-center items-center py-20">
            <div className="w-10 h-10 border-4 border-red-700 border-t-transparent rounded-full animate-spin"></div>
          </div>
        </div>
        <Footer />
      </main>
    }>
      <CollegesPageContent />
    </Suspense>
  );
}

