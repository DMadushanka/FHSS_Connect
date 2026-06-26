import React, { useState, useEffect } from 'react';
import { firestoreService, timetableService, hallService, courseService, miscService } from '../../services/firestore';
import { authService } from '../../services/auth';
import { FaCalendarAlt, FaFileUpload, FaList, FaTrash, FaPlus, FaDownload, FaExclamationTriangle, FaFileDownload, FaSync, FaBook, FaEdit, FaSearch } from 'react-icons/fa';
import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import { useNavigate } from 'react-router-dom';

const TimetableManagement = () => {
    const navigate = useNavigate();
    const [activeTab, setActiveTab] = useState('view');
    const [halls, setHalls] = useState([]);
    const [courses, setCourses] = useState([]);
    const [timetable, setTimetable] = useState([]);
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState({ type: '', text: '' });
    const [userRole, setUserRole] = useState(null);
    const [userDeptId, setUserDeptId] = useState(null);
    const [userDeptName, setUserDeptName] = useState(null);

    // Department list state
    const [departments, setDepartments] = useState([]);
    const [editingId, setEditingId] = useState(null);
    const [hallDeptFilter, setHallDeptFilter] = useState('all');
    const [hallTypeFilter, setHallTypeFilter] = useState('all');
    const [viewDeptFilter, setViewDeptFilter] = useState('all');
    const [viewSearchQuery, setViewSearchQuery] = useState('');

    const [manualEntry, setManualEntry] = useState({
        hallId: '',
        dayOfWeek: 'Monday',
        startTime: '',
        endTime: '',
        selectedCourses: [], // Array of { id, name, code, departmentId, faculty }
        faculty: '', // Primary department
        departmentId: '',
        medium: 'EML' // Default to English Medium
    });

    const [excelData, setExcelData] = useState([]);
    const [excelFile, setExcelFile] = useState(null);
    const [uploadSummary, setUploadSummary] = useState(null);




    useEffect(() => {
        checkUserAndLoad();
    }, []);

    const checkUserAndLoad = async () => {
        const user = authService.auth.currentUser;
        if (!user) {
            navigate('/login');
            return;
        }

        const role = await authService.getUserRole(user.uid);
        setUserRole(role);

        let deptId = null;
        let deptName = null;
        if (role === 'Department_Admin') {
            const fullUser = await firestoreService.getDoc('users', user.uid);
            deptId = fullUser?.departmentId;
            deptName = fullUser?.department || fullUser?.departmentName;
            setUserDeptId(deptId);
            setUserDeptName(deptName);
            setManualEntry(prev => ({ ...prev, faculty: deptName }));
            setViewDeptFilter(deptId);
        }

        loadHalls();
        loadCourses(deptId);
        loadTimetable(deptId);
        loadDepartments();
    };

    const loadDepartments = async () => {
        const data = await miscService.getDepartments();
        setDepartments(data.sort((a, b) => a.name.localeCompare(b.name)));
    };

    const loadHalls = async () => {
        let data = await hallService.getAllHalls();
        setHalls(data);
        if (data.length > 0 && !manualEntry.hallId) {
            setManualEntry(prev => ({ ...prev, hallId: data[0].id }));
        }
    };

    const loadCourses = async (deptId = null) => {
        let data = await courseService.getAllCourses();
        if (deptId) {
            data = data.filter(c => c.departmentId === deptId);
        }
        setCourses(data);
    };

    const loadTimetable = async (deptId = null) => {
        setLoading(true);
        try {
            const allEntries = await timetableService.getAllTimetableEntries();
            setTimetable(allEntries || []);
        } catch (error) {
            console.error('Error loading timetable:', error);
        } finally {
            setLoading(false);
        }
    };

    const timeToMins = (timeStr) => {
        if (!timeStr) return 0;
        const [h, m] = timeStr.split(':').map(Number);
        return (h || 0) * 60 + (m || 0);
    };

    const formatMinutes = (mins) => {
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
    };

    const handleManualSubmit = async (e) => {
        e.preventDefault();
        
        // Basic validation
        if (!manualEntry.hallId || manualEntry.selectedCourses.length === 0 || !manualEntry.startTime || !manualEntry.endTime) {
            setMessage({ type: 'error', text: 'Please fill in all required fields (Hall, Courses, and Time).' });
            return;
        }

        setLoading(true);
        setMessage({ type: '', text: '' });
        try {
            const hall = halls.find(h => h.id === manualEntry.hallId);
            
            // Join course info for display
            const combinedName = manualEntry.selectedCourses.map(c => c.name).join(' / ');
            const combinedCode = manualEntry.selectedCourses.map(c => c.code).join(' / ');
            const allCourseIds = manualEntry.selectedCourses.map(c => c.id);

            // Check conflict
            const conflict = await timetableService.checkTimetableConflict(
                manualEntry.hallId,
                manualEntry.dayOfWeek,
                manualEntry.startTime,
                manualEntry.endTime,
                editingId // Pass the excluded ID if editing
            );

            if (conflict) {
                setMessage({ type: 'error', text: `Clash detected! This slot overlaps with "${conflict.courseName}"` });
                setLoading(false);
                return;
            }

            if (editingId) {
                await timetableService.updateTimetableEntry(editingId, {
                    ...manualEntry,
                    courseName: combinedName,
                    courseCode: combinedCode,
                    courseIds: allCourseIds,
                    courses: manualEntry.selectedCourses,
                    hallName: hall.name,
                    medium: manualEntry.medium || 'EML',
                    source: 'manual'
                });
                setMessage({ type: 'success', text: 'Combined lecture schedule updated successfully!' });
                setEditingId(null);
            } else {
                await timetableService.addTimetableEntry({
                    ...manualEntry,
                    courseName: combinedName,
                    courseCode: combinedCode,
                    courseIds: allCourseIds, // Store array for queries
                    courses: manualEntry.selectedCourses, // Store full objects
                    hallName: hall.name,
                    medium: manualEntry.medium || 'EML',
                    source: 'manual'
                });
                setMessage({ type: 'success', text: 'Combined lecture schedule added successfully!' });
            }
            
            // Reset course selection and time, keep hall/dept for next entry
            setManualEntry(prev => ({ 
                ...prev, 
                selectedCourses: [],
                startTime: '', 
                endTime: '',
                medium: 'EML'
            }));
            loadTimetable(userDeptId);
            if (editingId) {
                setActiveTab('view');
            }
        } catch (error) {
            setMessage({ type: 'error', text: error.message });
        } finally {
            setLoading(false);
        }
    };

    const handleFileUpload = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (evt) => {
            const bstr = evt.target.result;
            const wb = XLSX.read(bstr, { type: 'binary' });
            const wsname = wb.SheetNames[0];
            const ws = wb.Sheets[wsname];
            const data = XLSX.utils.sheet_to_json(ws);
            setExcelData(data);
            setExcelFile(file);
        };
        reader.readAsBinaryString(file);
    };

    const downloadTemplate = async () => {
        if (departments.length === 0) {
            alert('Warning: No departments found. The Excel template dropdown for Departments will be empty. Please add departments in the Admin Dashboard first.');
        }
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Timetable Template');

        worksheet.columns = [
            { header: 'Hall Name', key: 'hallName', width: 25 },
            { header: 'Day', key: 'day', width: 15 },
            { header: 'Start Time', key: 'startTime', width: 15 },
            { header: 'End Time', key: 'endTime', width: 15 },
            { header: 'Course Name', key: 'courseName', width: 45 },
            { header: 'Department', key: 'department', width: 45 },
            { header: 'Medium', key: 'medium', width: 15 }
        ];

        worksheet.getRow(1).font = { bold: true, size: 12 };
        worksheet.getRow(1).fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFD9D9D9' }
        };

        const classesList = courses
            .map(c => `${c.code} - ${c.name}`)
            .sort((a, b) => a.localeCompare(b));

        const departmentsList = departments
            .map(d => typeof d === 'object' ? d.name : d)
            .sort((a, b) => a.localeCompare(b));

        const hallsList = halls.map(h => h.name).sort((a, b) => a.localeCompare(b));

        const sampleHall = halls.length > 0 ? halls[0].name : 'Select from dropdown';
        const sampleCourse = courses.length > 0 ? `${courses[0].code} - ${courses[0].name}` : 'Select from dropdown';

        worksheet.addRow({
            hallName: sampleHall,
            day: 'Monday',
            startTime: '09:00',
            endTime: '11:00',
            courseName: sampleCourse,
            department: departmentsList.length > 0 ? departmentsList[0] : 'Information & Communication Technology',
            medium: 'EML'
        });

        const daysOfWeek = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

        // Create hidden sheets for validation lists
        const daysSheet = workbook.addWorksheet('Days');
        daysOfWeek.forEach((day, index) => {
            daysSheet.getCell(`A${index + 1}`).value = day;
        });
        daysSheet.state = 'hidden';

        const deptsSheet = workbook.addWorksheet('Departments');
        departmentsList.forEach((dept, index) => {
            deptsSheet.getCell(`A${index + 1}`).value = dept;
        });
        deptsSheet.state = 'hidden';

        const mediumsSheet = workbook.addWorksheet('Mediums');
        ['EML', 'SML', 'TML'].forEach((med, index) => {
            mediumsSheet.getCell(`A${index + 1}`).value = med;
        });
        mediumsSheet.state = 'hidden';

        if (halls.length > 0) {
            const hallsSheet = workbook.addWorksheet('Halls');
            hallsList.forEach((hallName, index) => {
                hallsSheet.getCell(`A${index + 1}`).value = hallName;
            });
            hallsSheet.state = 'hidden';
        }

        if (courses.length > 0) {
            const coursesSheet = workbook.addWorksheet('Courses');
            classesList.forEach((courseStr, index) => {
                coursesSheet.getCell(`A${index + 1}`).value = courseStr;
            });
            coursesSheet.state = 'hidden';
        }

        for (let row = 2; row <= 101; row++) {
            // Hall Validation
            if (halls.length > 0) {
                worksheet.getCell(`A${row}`).dataValidation = {
                    type: 'list',
                    allowBlank: false,
                    formulae: [`Halls!$A$1:$A$${halls.length}`],
                    showErrorMessage: true,
                    errorStyle: 'error',
                    errorTitle: 'Invalid Hall',
                    error: 'Please select a hall from the dropdown list.'
                };
            }

            // Day Validation
            worksheet.getCell(`B${row}`).dataValidation = {
                type: 'list',
                allowBlank: false,
                formulae: [`Days!$A$1:$A$${daysOfWeek.length}`],
                showErrorMessage: true,
                errorStyle: 'error',
                errorTitle: 'Invalid Day',
                error: 'Please select a day from the dropdown list.'
            };

            // Time Formatting
            worksheet.getCell(`C${row}`).numFmt = 'hh:mm';
            worksheet.getCell(`C${row}`).value = null;

            worksheet.getCell(`D${row}`).numFmt = 'hh:mm';
            worksheet.getCell(`D${row}`).value = null;

            // Course Validation
            if (courses.length > 0) {
                worksheet.getCell(`E${row}`).dataValidation = {
                    type: 'list',
                    allowBlank: false,
                    formulae: [`Courses!$A$1:$A$${courses.length}`],
                    showErrorMessage: true,
                    errorStyle: 'error',
                    errorTitle: 'Invalid Course',
                    error: 'Please select a course from the dropdown list.'
                };
            }

            // Department Validation
            worksheet.getCell(`F${row}`).dataValidation = {
                type: 'list',
                allowBlank: false,
                formulae: [`Departments!$A$1:$A$${departmentsList.length}`],
                showErrorMessage: true,
                errorStyle: 'error',
                errorTitle: 'Invalid Department',
                error: 'Please select a department from the dropdown list.'
            };

            // Medium Validation
            worksheet.getCell(`G${row}`).dataValidation = {
                type: 'list',
                allowBlank: false,
                formulae: [`Mediums!$A$1:$A$3`],
                showErrorMessage: true,
                errorStyle: 'error',
                errorTitle: 'Invalid Medium',
                error: 'Please select a medium from the dropdown list (EML, SML, TML).'
            };
        }

        const buffer = await workbook.xlsx.writeBuffer();
        const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'Timetable_Template.xlsx';
        link.click();
        window.URL.revokeObjectURL(url);
    };

    const processExcelUpload = async () => {
        if (!excelData.length) return;
        setLoading(true);
        setUploadSummary(null);

        let success = 0;
        let failed = 0;
        let errors = [];

        // Helper to convert Excel decimal time to HH:mm
        const formatExcelTime = (val) => {
            if (!val) return '';
            // If it's already a string like "09:00", return it
            if (typeof val === 'string') return val;
            // If it's a number (Excel fraction of day)
            if (typeof val === 'number') {
                const totalMinutes = Math.round(val * 24 * 60);
                const hours = Math.floor(totalMinutes / 60);
                const minutes = totalMinutes % 60;
                return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
            }
            return String(val);
        };

        for (const row of excelData) {
            try {
                const hallName = row['Hall Name'] || row['Hall'];
                const day = row['Day'];
                const start = formatExcelTime(row['Start Time']);
                const end = formatExcelTime(row['End Time']);
                const courseRaw = row['Course Name'] || row['Course'];
                const faculty = row['Department'] || row['Faculty']; // Accept 'Department' or 'Faculty'
                const medium = row['Medium'] || 'EML';

                if (!hallName || !day || !start || !end) {
                    throw new Error('Missing required fields');
                }

                // If course was selected from dropdown (Code - Name), extract the code or use name
                // For simplicity, we'll store the whole string or just the name if user wants
                // But usually we want just the name or code. Let's keep it flexible.
                // If the user selected "ANT 1213 - Intro...", we might want to store "ANT 1213" or the whole thing.
                // The current app displays 'courseName'. Storing the full string is fine for display.
                // Or if we want to reverse lookup the course ID, we could.
                // For now, let's clean it up if it matches the pattern "Code - Name"
                let courseName = courseRaw;
                if (courseRaw && courseRaw.includes(' - ')) {
                    // Optional: trim to just name or code? User request says "select from course list".
                    // The manual entry stores "courseName".
                    // If we store "Code - Name", it might look long on the timetable card.
                    // Let's store the full string if selected, or just name.
                    // Actually, let's keep it as is, it's informative.
                }

                const hall = halls.find(h => h.name && hallName && h.name.toLowerCase() === hallName.toLowerCase());
                if (!hall) throw new Error(`Hall "${hallName}" not found`);

                await timetableService.addTimetableEntry({
                    hallId: hall.id,
                    hallName: hall.name,
                    dayOfWeek: day,
                    startTime: start,
                    endTime: end,
                    courseName: courseName,
                    faculty: faculty,
                    medium: medium,
                    source: 'excel'
                });
                success++;
            } catch (err) {
                failed++;
                errors.push(`Row ${excelData.indexOf(row) + 2}: ${err.message}`);
            }
        }

        setUploadSummary({ success, failed, errors });
        setLoading(false);
        if (success > 0) loadTimetable(userDeptId);
    };

    const handleEdit = (entry) => {
        const dept = departments.find(d => d.name === entry.faculty || d.id === entry.departmentId);
        const resolvedDeptId = dept ? dept.id : '';

        let resolvedCourses = [];
        if (entry.courses && entry.courses.length > 0) {
            resolvedCourses = entry.courses;
        } else if (entry.courseIds && entry.courseIds.length > 0) {
            resolvedCourses = entry.courseIds.map(cid => {
                const found = courses.find(c => c.id === cid);
                return found ? {
                    id: found.id,
                    name: found.name,
                    code: found.code,
                    departmentId: found.departmentId,
                    faculty: found.faculty
                } : null;
            }).filter(Boolean);
        }

        if (resolvedCourses.length === 0 && entry.courseName) {
            const names = entry.courseName.split(' / ');
            const codes = entry.courseCode ? entry.courseCode.split(' / ') : [];
            names.forEach((name, index) => {
                const code = codes[index] || '';
                const found = courses.find(c => c.name === name || c.code === code);
                if (found) {
                    resolvedCourses.push({
                        id: found.id,
                        name: found.name,
                        code: found.code,
                        departmentId: found.departmentId,
                        faculty: found.faculty
                    });
                } else {
                    resolvedCourses.push({
                        id: `fallback-${index}`,
                        name: name,
                        code: code || 'Unknown',
                        departmentId: resolvedDeptId,
                        faculty: entry.faculty || ''
                    });
                }
            });
        }

        setManualEntry({
            hallId: entry.hallId || '',
            dayOfWeek: entry.dayOfWeek || 'Monday',
            startTime: entry.startTime || '',
            endTime: entry.endTime || '',
            selectedCourses: resolvedCourses,
            faculty: entry.faculty || '',
            departmentId: resolvedDeptId,
            medium: entry.medium || 'EML'
        });
        setEditingId(entry.id);
        setActiveTab('manual');
    };

    const handleDelete = async (id) => {
        if (!window.confirm('Are you sure you want to delete this entry?')) return;
        try {
            await timetableService.deleteTimetableEntry(id);
            setTimetable(timetable.filter(t => t.id !== id));
        } catch (error) {
            alert('Failed to delete: ' + error.message);
        }
    };

    return (
        <main style={styles.container} role="main" aria-label="Timetable Management">
            <style>
                {`
                    select option {
                        background-color: #1a1a1a !important;
                        color: white !important;
                    }
                    select:focus {
                        border-color: #D4AF37 !important;
                        box-shadow: 0 0 0 2px rgba(212, 175, 55, 0.2);
                    }
                `}
            </style>
            <header style={styles.header}>
                <h1 style={styles.title}>Timetable Management</h1>
                {userDeptName && <div style={{ color: 'var(--accent-gold)', fontWeight: 'bold' }}>Scope: {userDeptName} Department</div>}
            </header>

            <nav style={styles.tabContainer} role="tablist" aria-label="Timetable sections">
                <TabButton
                    active={activeTab === 'view'}
                    onClick={() => setActiveTab('view')}
                    icon={<FaList />}
                    label="View Timetables"
                    ariaLabel="View all timetables"
                    ariaControls="view-panel"
                />
                <TabButton
                    active={activeTab === 'manual'}
                    onClick={() => setActiveTab('manual')}
                    icon={<FaPlus />}
                    label="Manual Entry"
                    ariaLabel="Add manual timetable entry"
                    ariaControls="manual-panel"
                />

                <TabButton
                    active={activeTab === 'excel'}
                    onClick={() => setActiveTab('excel')}
                    icon={<FaFileUpload />}
                    label="Excel Upload"
                    ariaLabel="Upload timetable from Excel"
                    ariaControls="excel-panel"
                />
            </nav>

            <div className="glass-panel" style={styles.content}>
                {message.text && (
                    <div
                        role="alert"
                        aria-live="polite"
                        style={{
                            ...styles.message,
                            background: message.type === 'error' ? 'rgba(231, 76, 60, 0.3)' : 'rgba(46, 204, 113, 0.3)',
                            border: `2px solid ${message.type === 'error' ? '#e74c3c' : '#2ecc71'}`,
                            color: message.type === 'error' ? '#ff6b6b' : '#51cf66'
                        }}
                    >
                        {message.text}
                    </div>
                )}

                {activeTab === 'view' && (
                    <section id="view-panel" role="tabpanel" aria-labelledby="view-tab">
                        <div style={styles.sectionHeader}>
                            <h2 style={styles.sectionTitle}>Scheduled Lectures</h2>
                            <div style={{ display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <label htmlFor="view-dept-filter" style={{ color: '#D4AF37', fontWeight: '600', fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Filter Dept:</label>
                                    <select
                                        id="view-dept-filter"
                                        value={viewDeptFilter}
                                        onChange={(e) => setViewDeptFilter(e.target.value)}
                                        style={{
                                            ...styles.input,
                                            width: 'auto',
                                            minWidth: '220px',
                                            padding: '8px 12px',
                                            height: 'auto',
                                            margin: 0
                                        }}
                                        disabled={userRole === 'Department_Admin'}
                                    >
                                        <option value="all" style={{ color: 'black' }}>All Departments</option>
                                        {departments.map((dept) => (
                                            <option key={dept.id} value={dept.id} style={{ color: 'black' }}>{dept.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <button
                                    onClick={() => loadTimetable(userDeptId)}
                                    style={styles.refreshButton}
                                    aria-label="Refresh timetable data"
                                >
                                    <FaSync aria-hidden="true" /> Refresh
                                </button>
                            </div>
                        </div>
                        <div style={{ marginBottom: '20px', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                            <div style={{ flex: 1, minWidth: '280px', position: 'relative' }}>
                                <input
                                    type="text"
                                    placeholder="Search by course name, course code, hall, day..."
                                    value={viewSearchQuery}
                                    onChange={(e) => setViewSearchQuery(e.target.value)}
                                    style={{
                                        ...styles.input,
                                        margin: 0,
                                        paddingLeft: '38px',
                                        background: 'rgba(255, 255, 255, 0.05)',
                                        color: 'white',
                                        border: '1px solid var(--glass-border)'
                                    }}
                                />
                                <FaSearch style={{
                                    position: 'absolute',
                                    left: '14px',
                                    top: '50%',
                                    transform: 'translateY(-50%)',
                                    color: '#888'
                                }} />
                            </div>
                        </div>
                        <div style={styles.tableWrapper}>
                            <table style={styles.table} aria-label="Timetable entries">
                                <thead>
                                    <tr style={styles.tableHeaderRow}>
                                        <th scope="col" style={styles.th}>Hall</th>
                                        <th scope="col" style={styles.th}>Day</th>
                                        <th scope="col" style={styles.th}>Time</th>
                                        <th scope="col" style={styles.th}>Course</th>
                                        <th scope="col" style={styles.th}>Department</th>
                                        <th scope="col" style={styles.th}>Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {(() => {
                                        const filtered = timetable.filter(entry => {
                                            // Department filter
                                            const matchesDept = viewDeptFilter === 'all' || 
                                                                entry.departmentId === viewDeptFilter || 
                                                                (departments.find(d => d.id === viewDeptFilter)?.name === entry.faculty);
                                            if (!matchesDept) return false;

                                            // Search query filter
                                            if (viewSearchQuery.trim()) {
                                                const query = viewSearchQuery.toLowerCase();
                                                const courseName = (entry.courseName || '').toLowerCase();
                                                const courseCode = (entry.courseCode || '').toLowerCase();
                                                const hallName = (entry.hallName || '').toLowerCase();
                                                const dayOfWeek = (entry.dayOfWeek || '').toLowerCase();
                                                
                                                return courseName.includes(query) || 
                                                       courseCode.includes(query) || 
                                                       hallName.includes(query) || 
                                                       dayOfWeek.includes(query);
                                            }

                                            return true;
                                        });
                                        if (filtered.length === 0) {
                                            return (
                                                <tr>
                                                    <td colSpan="6" style={styles.emptyState}>
                                                        {loading ? 'Loading timetables...' : 'No timetables found for this department.'}
                                                    </td>
                                                </tr>
                                            );
                                        }
                                        return filtered.map(entry => (
                                            <tr key={entry.id} style={styles.tableRow}>
                                                <td style={styles.td}>{entry.hallName}</td>
                                                <td style={styles.td}>{entry.dayOfWeek}</td>
                                                <td style={styles.td}>{entry.startTime} - {entry.endTime}</td>
                                                <td style={styles.td}>{entry.courseName} ({entry.medium || 'EML'})</td>
                                                <td style={styles.td}>{entry.faculty}</td>
                                                <td style={styles.td}>
                                                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                                        <button
                                                            onClick={() => handleEdit(entry)}
                                                            style={styles.editButton}
                                                            aria-label={`Edit timetable entry for ${entry.courseName}`}
                                                        >
                                                            <FaEdit aria-hidden="true" /> Edit
                                                        </button>
                                                        <button
                                                            onClick={() => handleDelete(entry.id)}
                                                            style={styles.deleteButton}
                                                            aria-label={`Delete timetable entry for ${entry.courseName}`}
                                                        >
                                                            <FaTrash aria-hidden="true" /> Delete
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ));
                                    })()}
                                </tbody>
                            </table>
                        </div>
                    </section>
                )}

                {activeTab === 'manual' && (
                    <section id="manual-panel" role="tabpanel" aria-labelledby="manual-tab">
                        <form onSubmit={handleManualSubmit} style={styles.form} aria-label="Manual timetable entry form">
                            <div style={styles.formHeader}>
                                <h2 style={styles.formTitle}>{editingId ? 'Edit Scheduled Lecture' : 'Add Lecture Schedule'}</h2>
                                <p style={styles.formSubtitle}>{editingId ? 'Modify existing scheduled lecture details and times' : 'Cascading selection and conflict-aware scheduling'}</p>
                            </div>

                            <div style={styles.formRow}>
                                {/* Step 1: Department */}
                                <div style={styles.formGroup}>
                                    <label htmlFor="department" style={styles.label}>1. Select Department *</label>
                                    <select
                                        id="department"
                                        value={manualEntry.departmentId}
                                        onChange={e => {
                                            const dept = departments.find(d => d.id === e.target.value);
                                            setManualEntry({ 
                                                ...manualEntry, 
                                                departmentId: e.target.value, 
                                                faculty: dept?.name || '',
                                                courseId: '', courseName: '', courseCode: '',
                                                hallId: ''
                                            });
                                        }}
                                        style={styles.input}
                                        required
                                        disabled={userRole === 'Department_Admin'}
                                    >
                                        <option value="">-- Choose Department --</option>
                                        {departments.map((dept) => (
                                            <option key={dept.id} value={dept.id}>{dept.name}</option>
                                        ))}
                                    </select>
                                </div>

                                {/* Step 2: Course(s) */}
                                <div style={styles.formGroup}>
                                    <label htmlFor="course-select" style={styles.label}>2. Add Courses to Lecture *</label>
                                    <div style={{ display: 'flex', gap: '10px' }}>
                                        <select
                                            id="course-select"
                                            value=""
                                            onChange={e => {
                                                const course = courses.find(c => c.id === e.target.value);
                                                if (course && !manualEntry.selectedCourses.find(sc => sc.id === course.id)) {
                                                    setManualEntry({ 
                                                        ...manualEntry, 
                                                        selectedCourses: [...manualEntry.selectedCourses, {
                                                            id: course.id,
                                                            name: course.name,
                                                            code: course.code,
                                                            departmentId: course.departmentId,
                                                            faculty: course.faculty || manualEntry.faculty
                                                        }]
                                                    });
                                                }
                                            }}
                                            style={{...styles.input, opacity: !manualEntry.departmentId ? 0.5 : 1}}
                                            disabled={!manualEntry.departmentId}
                                        >
                                            <option value="">-- Choose Course to Add --</option>
                                            {courses
                                                .filter(c => c.departmentId === manualEntry.departmentId)
                                                .sort((a, b) => a.code.localeCompare(b.code))
                                                .map((c) => (
                                                    <option key={c.id} value={c.id}>
                                                        {c.code} - {c.name}
                                                    </option>
                                                ))}
                                        </select>
                                    </div>
                                    
                                    {/* Selected Courses List */}
                                    <div style={styles.selectedCoursesList}>
                                        {manualEntry.selectedCourses.map((c, idx) => (
                                            <div key={idx} style={styles.courseChip}>
                                                <div style={styles.chipInfo}>
                                                    <span style={styles.chipCode}>{c.code}</span>
                                                    <span style={styles.chipName}>{c.name}</span>
                                                </div>
                                                <button 
                                                    type="button" 
                                                    onClick={() => setManualEntry({
                                                        ...manualEntry,
                                                        selectedCourses: manualEntry.selectedCourses.filter(sc => sc.id !== c.id)
                                                    })}
                                                    style={styles.removeChipBtn}
                                                >
                                                    &times;
                                                </button>
                                            </div>
                                        ))}
                                        {manualEntry.selectedCourses.length === 0 && (
                                            <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: '0.9rem', fontStyle: 'italic', margin: '5px 0' }}>
                                                No courses added yet. Select from dropdown above.
                                            </p>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div style={styles.formRow}>
                                {/* Step 3: Hall */}
                                <div style={styles.formGroup}>
                                    <label htmlFor="hall-select" style={styles.label}>3. Select Hall *</label>
                                    
                                    {/* Hall Filters Row */}
                                    <div style={{ display: 'flex', gap: '10px', marginBottom: '10px' }}>
                                        {/* Department Filter */}
                                        <div style={{ flex: 1 }}>
                                            <label htmlFor="hall-dept-filter" style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.6)', display: 'block', marginBottom: '4px' }}>Filter by Dept</label>
                                            <select
                                                id="hall-dept-filter"
                                                value={hallDeptFilter}
                                                onChange={e => setHallDeptFilter(e.target.value)}
                                                style={{ ...styles.input, padding: '8px 12px', fontSize: '0.9rem' }}
                                            >
                                                <option value="all">All Departments</option>
                                                <option value="all_central">Central / General</option>
                                                {departments.map(d => (
                                                    <option key={d.id} value={d.id}>{d.name}</option>
                                                ))}
                                            </select>
                                        </div>

                                        {/* Type Filter */}
                                        <div style={{ flex: 1 }}>
                                            <label htmlFor="hall-type-filter" style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.6)', display: 'block', marginBottom: '4px' }}>Filter by Type</label>
                                            <select
                                                id="hall-type-filter"
                                                value={hallTypeFilter}
                                                onChange={e => setHallTypeFilter(e.target.value)}
                                                style={{ ...styles.input, padding: '8px 12px', fontSize: '0.9rem' }}
                                            >
                                                <option value="all">All Types</option>
                                                <option value="Lecture Hall">Lecture Hall</option>
                                                <option value="Auditorium">Auditorium</option>
                                                <option value="Laboratory">Laboratory</option>
                                                <option value="Meeting Room">Meeting Room</option>
                                                <option value="Other">Other</option>
                                            </select>
                                        </div>
                                    </div>

                                    {/* Actual Hall Select Dropdown */}
                                    <select
                                        id="hall-select"
                                        value={manualEntry.hallId}
                                        onChange={(e) => setManualEntry({ ...manualEntry, hallId: e.target.value })}
                                        style={styles.input}
                                        required
                                    >
                                        <option value="">-- Choose Hall --</option>
                                        {halls
                                            .filter(h => {
                                                const matchesDept = hallDeptFilter === 'all' || 
                                                                    (hallDeptFilter === 'all_central' && (h.departmentId === 'all' || !h.departmentId)) || 
                                                                    h.departmentId === hallDeptFilter;
                                                const hType = h.hallType || h.type || 'Lecture Hall';
                                                const matchesType = hallTypeFilter === 'all' || 
                                                                    hType === hallTypeFilter ||
                                                                    (typeof hType === 'string' && hType.split(',').map(s => s.trim()).includes(hallTypeFilter)) ||
                                                                    (Array.isArray(hType) && hType.includes(hallTypeFilter));
                                                return matchesDept && matchesType;
                                            })
                                            .map(h => {
                                                const displayTypes = Array.isArray(h.hallType) ? h.hallType.join(', ') : (h.hallType || h.type || 'Lecture Hall');
                                                return (
                                                    <option key={h.id} value={h.id} style={{ color: 'black' }}>
                                                        {h.name} ({displayTypes}{h.departmentName ? ` - ${h.departmentName}` : ''})
                                                     </option>
                                                );
                                            })}
                                    </select>
                                </div>

                                {/* Step 4: Day of Week */}
                                <div style={styles.formGroup}>
                                    <label style={styles.label}>4. Day of the Week *</label>
                                    <div style={styles.dayBtnRow}>
                                        {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].map(d => (
                                            <button
                                                key={d}
                                                type="button"
                                                onClick={() => setManualEntry({ ...manualEntry, dayOfWeek: d })}
                                                style={{
                                                    ...styles.dayBtn,
                                                    background: manualEntry.dayOfWeek === d ? 'var(--primary-maroon)' : 'rgba(255,255,255,0.05)',
                                                    borderColor: manualEntry.dayOfWeek === d ? 'var(--accent-gold)' : 'rgba(255,255,255,0.1)'
                                                }}
                                            >
                                                {d.substring(0, 3)}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            <div style={styles.formRow}>
                                {/* Step 4.5: Language Medium */}
                                <div style={styles.formGroup}>
                                    <label htmlFor="medium-select" style={styles.label}>Select Language Medium *</label>
                                    <select
                                        id="medium-select"
                                        value={manualEntry.medium}
                                        onChange={e => setManualEntry({ ...manualEntry, medium: e.target.value })}
                                        style={styles.input}
                                        required
                                    >
                                        <option value="EML">English Medium Lecture (EML)</option>
                                        <option value="SML">Sinhala Medium Lecture (SML)</option>
                                        <option value="TML">Tamil Medium Lecture (TML)</option>
                                    </select>
                                </div>
                                <div style={styles.formGroup}></div>
                            </div>

                            {/* Step 5: Time Selection & Chart */}
                            <div style={styles.timeSection}>
                                <div style={styles.timeHeader}>
                                    <label style={styles.label}>5. Select Time Slot *</label>
                                    <div style={styles.timeInputRow}>
                                        <input
                                            type="time"
                                            value={manualEntry.startTime}
                                            onChange={e => setManualEntry({ ...manualEntry, startTime: e.target.value })}
                                            style={styles.timeInput}
                                            required
                                        />
                                        <span style={{ color: '#888' }}>to</span>
                                        <input
                                            type="time"
                                            value={manualEntry.endTime}
                                            onChange={e => setManualEntry({ ...manualEntry, endTime: e.target.value })}
                                            style={styles.timeInput}
                                            required
                                        />
                                    </div>
                                </div>

                                {/* Availability Chart */}
                                {manualEntry.hallId && (
                                    <div style={styles.availabilityChart}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                                            <div style={styles.chartTitle}>Hall Availability for {manualEntry.dayOfWeek}</div>
                                            {(manualEntry.startTime || manualEntry.endTime) && (
                                                <button 
                                                    type="button" 
                                                    onClick={() => setManualEntry({ ...manualEntry, startTime: '', endTime: '' })}
                                                    style={styles.resetTimeBtn}
                                                >
                                                    Clear Selection
                                                </button>
                                            )}
                                        </div>
                                        <p style={styles.chartHint}>Click on the timeline below to select Start and End times</p>
                                        <div style={styles.timeline}>
                                            {/* Hour markers */}
                                            {[8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22].map(h => (
                                                <div key={h} style={{...styles.timelineMarker, left: `${((h - 8) / 14) * 100}%`}}>
                                                    <span style={styles.markerText}>{h}:00</span>
                                                    <div style={styles.markerLine}></div>
                                                </div>
                                            ))}
                                            
                                            {/* Timeline Track */}
                                            <div 
                                                style={styles.timelineTrack}
                                                onClick={(e) => {
                                                    const rect = e.currentTarget.getBoundingClientRect();
                                                    const x = e.clientX - rect.left;
                                                    const pct = x / rect.width;
                                                    const totalMins = 14 * 60; // 8:00 to 22:00
                                                    let mins = 480 + (pct * totalMins);
                                                    
                                                    // Snap to 15 mins
                                                    mins = Math.round(mins / 15) * 15;
                                                    const timeStr = formatMinutes(mins);

                                                    // Get busy slots for this hall/day (excluding currently edited entry)
                                                    const busySlots = timetable
                                                        .filter(t => t.hallId === manualEntry.hallId && t.dayOfWeek === manualEntry.dayOfWeek && t.id !== editingId)
                                                        .map(t => ({ start: timeToMins(t.startTime), end: timeToMins(t.endTime) }));

                                                    // 1. Check if clicked point itself is inside a busy slot
                                                    const isInsideBusy = busySlots.some(s => mins > s.start && mins < s.end);
                                                    if (isInsideBusy) {
                                                        alert("This time slot is already booked!");
                                                        return;
                                                    }

                                                    if (!manualEntry.startTime || (manualEntry.startTime && manualEntry.endTime)) {
                                                        // Setting start time
                                                        setManualEntry({ ...manualEntry, startTime: timeStr, endTime: '' });
                                                    } else {
                                                        // Setting end time
                                                        const startMins = timeToMins(manualEntry.startTime);
                                                        if (mins > startMins) {
                                                            // Check if the range [startMins, mins] overlaps any busy slot
                                                            const hasOverlap = busySlots.some(s => 
                                                                (startMins < s.end && mins > s.start)
                                                            );
                                                            
                                                            if (hasOverlap) {
                                                                alert("Selection overlaps with an existing booking!");
                                                                return;
                                                            }

                                                            setManualEntry({ ...manualEntry, endTime: timeStr });
                                                        } else {
                                                            // If clicked before start time, treat as new start time
                                                            setManualEntry({ ...manualEntry, startTime: timeStr, endTime: '' });
                                                        }
                                                    }
                                                }}
                                            >
                                                {/* Busy Periods */}
                                                {timetable
                                                    .filter(t => t.hallId === manualEntry.hallId && t.dayOfWeek === manualEntry.dayOfWeek && t.id !== editingId)
                                                    .map((t, idx) => {
                                                        const start = timeToMins(t.startTime);
                                                        const end = timeToMins(t.endTime);
                                                        const left = ((start - 480) / 840) * 100;
                                                        const width = ((end - start) / 840) * 100;
                                                        return (
                                                            <div 
                                                                key={idx} 
                                                                style={{...styles.busySlot, left: `${left}%`, width: `${width}%`}}
                                                                title={`${t.courseName} (${t.startTime}-${t.endTime})`}
                                                            />
                                                        );
                                                    })
                                                }
                                                
                                                {/* Current Selection */}
                                                {manualEntry.startTime && (() => {
                                                    const start = timeToMins(manualEntry.startTime);
                                                    const left = ((start - 480) / 840) * 100;
                                                    
                                                    if (manualEntry.endTime) {
                                                        const end = timeToMins(manualEntry.endTime);
                                                        const width = ((end - start) / 840) * 100;
                                                        return <div style={{...styles.selectionSlot, left: `${left}%`, width: `${width}%`}} />;
                                                    } else {
                                                        // Visual indicator for start point
                                                        return <div style={{...styles.selectionMarker, left: `${left}%`}} />;
                                                    }
                                                })()}
                                            </div>
                                        </div>
                                        <div style={styles.legend}>
                                            <div style={styles.legendItem}><div style={{...styles.legendBox, background: '#e74c3c'}}></div> Booked</div>
                                            <div style={styles.legendItem}><div style={{...styles.legendBox, background: '#2ecc71'}}></div> Selected</div>
                                            <div style={styles.legendItem}><div style={{...styles.legendBox, background: 'rgba(255,255,255,0.1)'}}></div> Available</div>
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div style={styles.formFooter}>
                                <button
                                    type="submit"
                                    className="btn-primary btn-pulse"
                                    style={styles.submitButton}
                                    disabled={loading}
                                >
                                    {loading ? 'Processing...' : (editingId ? 'Update Timetable' : 'Save to Timetable')}
                                </button>
                                {editingId && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setEditingId(null);
                                            setManualEntry(prev => ({
                                                ...prev,
                                                selectedCourses: [],
                                                startTime: '',
                                                endTime: '',
                                                medium: 'EML'
                                            }));
                                            setActiveTab('view');
                                        }}
                                        style={{
                                            ...styles.submitButton,
                                            background: 'rgba(255, 255, 255, 0.1)',
                                            color: '#fff',
                                            border: '1px solid rgba(255, 255, 255, 0.2)',
                                            marginLeft: '15px',
                                            cursor: 'pointer'
                                        }}
                                    >
                                        Cancel Edit
                                    </button>
                                )}
                            </div>
                        </form>
                    </section>
                )}

                {activeTab === 'excel' && (
                    <section id="excel-panel" role="tabpanel" aria-labelledby="excel-tab" style={styles.excelSection}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                            <h2 style={styles.formTitle}>Bulk Upload Timetable</h2>
                            <button
                                onClick={downloadTemplate}
                                className="btn-pulse"
                                style={styles.downloadButton}
                                aria-label="Download Excel template"
                            >
                                <FaFileDownload aria-hidden="true" /> Download Template
                            </button>
                        </div>

                        <p style={styles.description}>
                            Upload an Excel file (.xlsx) with columns: Hall Name, Day, Start Time, End Time, Course Name, Department
                        </p>

                        <div style={styles.uploadZone}>
                            <FaDownload size={48} color="var(--accent-gold)" style={{ marginBottom: '20px' }} aria-hidden="true" />
                            <label htmlFor="file-upload" style={styles.uploadLabel}>
                                <input
                                    id="file-upload"
                                    type="file"
                                    accept=".xlsx, .xls"
                                    onChange={handleFileUpload}
                                    style={styles.fileInput}
                                    aria-label="Select Excel file to upload"
                                />
                                Choose Excel File
                            </label>
                        </div>

                        {excelData.length > 0 && (
                            <div style={styles.preview}>
                                <h3 style={styles.previewTitle}>Preview ({excelData.length} entries)</h3>
                                <div style={styles.previewBox}>
                                    <pre style={styles.previewContent}>{JSON.stringify(excelData.slice(0, 3), null, 2)} ...</pre>
                                </div>
                                <button
                                    onClick={processExcelUpload}
                                    className="btn-primary btn-pulse"
                                    style={styles.processButton}
                                    disabled={loading}
                                    aria-busy={loading}
                                >
                                    {loading ? 'Processing...' : 'Upload & Process'}
                                </button>
                            </div>
                        )}

                        {uploadSummary && (
                            <div style={styles.summary} role="status" aria-live="polite">
                                <h3 style={styles.summaryTitle}>Upload Summary</h3>
                                <div style={styles.summarySuccess}>Successfully Added: {uploadSummary.success}</div>
                                <div style={styles.summaryFailed}>Failed: {uploadSummary.failed}</div>
                                {uploadSummary.errors.length > 0 && (
                                    <div style={styles.errorSection}>
                                        <strong style={styles.errorTitle}>Errors:</strong>
                                        <ul style={styles.errorList}>
                                            {uploadSummary.errors.map((err, i) => <li key={i}>{err}</li>)}
                                        </ul>
                                    </div>
                                )}
                            </div>
                        )}
                    </section>
                )}
            </div>
        </main>
    );
};

const TabButton = ({ active, icon, label, onClick, ariaLabel, ariaControls }) => (
    <button
        onClick={onClick}
        role="tab"
        aria-selected={active}
        aria-label={ariaLabel}
        aria-controls={ariaControls}
        style={{
            ...styles.tabButton,
            background: active ? 'linear-gradient(135deg, #8B1538 0%, #a91d42 100%)' : 'rgba(255,255,255,0.08)',
            border: active ? '2px solid #D4AF37' : '2px solid rgba(255,255,255,0.15)',
            color: active ? '#ffffff' : '#d0d0d0',
            fontWeight: active ? '600' : '500',
            transform: active ? 'translateY(-2px)' : 'translateY(0)',
            boxShadow: active ? '0 6px 20px rgba(212, 175, 55, 0.3)' : '0 2px 8px rgba(0,0,0,0.2)'
        }}
    >
        <span aria-hidden="true">{icon}</span>
        <span style={styles.tabLabel}>{label}</span>
    </button>
);

const styles = {
    container: {
        maxWidth: '1400px',
        margin: '0 auto',
        padding: '24px',
        color: '#ffffff',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
    },
    header: {
        marginBottom: '32px'
    },
    title: {
        color: '#D4AF37',
        fontSize: '2.5rem',
        fontWeight: '700',
        marginBottom: '8px',
        letterSpacing: '-0.5px'
    },
    tabContainer: {
        display: 'flex',
        gap: '16px',
        marginBottom: '32px',
        flexWrap: 'wrap'
    },
    tabButton: {
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        padding: '16px 24px',
        borderRadius: '12px',
        cursor: 'pointer',
        transition: 'all 0.3s ease',
        fontSize: '1.05rem',
        outline: 'none'
    },
    tabLabel: {
        fontSize: '1.05rem'
    },
    content: {
        padding: '40px',
        minHeight: '500px',
        borderRadius: '16px'
    },
    message: {
        padding: '18px 24px',
        borderRadius: '12px',
        marginBottom: '24px',
        fontSize: '1.05rem',
        fontWeight: '500'
    },
    sectionHeader: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: '24px',
        flexWrap: 'wrap',
        gap: '16px'
    },
    sectionTitle: {
        fontSize: '1.8rem',
        fontWeight: '600',
        color: '#ffffff',
        margin: 0
    },
    refreshButton: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        background: 'rgba(212, 175, 55, 0.15)',
        border: '2px solid #D4AF37',
        color: '#D4AF37',
        padding: '10px 20px',
        borderRadius: '8px',
        cursor: 'pointer',
        fontSize: '1rem',
        fontWeight: '500',
        transition: 'all 0.3s ease'
    },
    tableWrapper: {
        overflowX: 'auto',
        borderRadius: '12px',
        border: '1px solid rgba(255,255,255,0.1)'
    },
    table: {
        width: '100%',
        borderCollapse: 'collapse',
        minWidth: '900px'
    },
    tableHeaderRow: {
        background: 'rgba(255,255,255,0.05)',
        borderBottom: '2px solid rgba(212, 175, 55, 0.3)'
    },
    th: {
        padding: '16px',
        textAlign: 'left',
        fontSize: '1.05rem',
        fontWeight: '600',
        color: '#D4AF37'
    },
    tableRow: {
        borderBottom: '1px solid rgba(255,255,255,0.08)',
        transition: 'background 0.2s ease'
    },
    td: {
        padding: '16px',
        fontSize: '1rem',
        color: '#e8e8e8'
    },
    badge: {
        fontSize: '0.9rem',
        padding: '4px 12px',
        borderRadius: '12px',
        background: 'rgba(212, 175, 55, 0.2)',
        color: '#D4AF37',
        fontWeight: '500',
        border: '1px solid rgba(212, 175, 55, 0.4)'
    },
    deleteButton: {
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        color: '#ff6b6b',
        background: 'rgba(255, 107, 107, 0.1)',
        border: '1px solid rgba(255, 107, 107, 0.3)',
        padding: '8px 16px',
        borderRadius: '8px',
        cursor: 'pointer',
        fontSize: '0.95rem',
        fontWeight: '500',
        transition: 'all 0.3s ease'
    },
    editButton: {
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        color: '#D4AF37',
        background: 'rgba(212, 175, 55, 0.1)',
        border: '1px solid rgba(212, 175, 55, 0.3)',
        padding: '8px 16px',
        borderRadius: '8px',
        cursor: 'pointer',
        fontSize: '0.95rem',
        fontWeight: '500',
        transition: 'all 0.3s ease'
    },
    emptyState: {
        padding: '48px',
        textAlign: 'center',
        color: '#a0a0a0',
        fontSize: '1.1rem'
    },
    form: { maxWidth: '900px', margin: '0 auto' },
    formHeader: { marginBottom: '30px' },
    formSubtitle: { color: 'rgba(255,255,255,0.6)', fontSize: '0.9rem', marginTop: '4px' },
    formRow: { display: 'flex', gap: '24px', marginBottom: '20px' },
    formGroup: { flex: 1, display: 'flex', flexDirection: 'column', gap: '8px' },
    label: { fontSize: '0.95rem', fontWeight: '600', color: '#ffffff', display: 'block' },
    input: { 
        width: '100%',
        padding: '12px 16px', 
        borderRadius: '8px', 
        background: 'rgba(255,255,255,0.08)', 
        border: '1px solid rgba(255,255,255,0.15)', 
        color: '#ffffff', 
        fontSize: '1rem',
        outline: 'none',
        boxSizing: 'border-box',
        appearance: 'none',
        WebkitAppearance: 'none',
        backgroundImage: `url("data:image/svg+xml;charset=UTF-8,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3e%3cpolyline points='6 9 12 15 18 9'%3e%3c/polyline%3e%3c/svg%3e")`,
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'right 12px center',
        backgroundSize: '16px',
        paddingRight: '40px'
    },
    dayBtnRow: { display: 'flex', gap: '10px' },
    dayBtn: { 
        flex: 1, 
        padding: '10px', 
        borderRadius: '8px', 
        border: '1px solid', 
        color: '#fff', 
        cursor: 'pointer', 
        fontSize: '0.9rem', 
        fontWeight: 'bold',
        transition: 'all 0.3s'
    },
    timeSection: { 
        background: 'rgba(0,0,0,0.2)', 
        padding: '24px', 
        borderRadius: '12px', 
        border: '1px solid rgba(255,255,255,0.05)',
        marginTop: '10px'
    },
    timeHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' },
    timeInputRow: { display: 'flex', alignItems: 'center', gap: '12px' },
    timeInput: { 
        padding: '10px 14px', 
        borderRadius: '8px', 
        background: '#8B1538', 
        border: '1px solid #D4AF37', 
        color: '#fff', 
        fontSize: '1.1rem', 
        fontWeight: 'bold' 
    },
    availabilityChart: { marginTop: '20px' },
    chartTitle: { fontSize: '0.9rem', color: '#D4AF37', marginBottom: '30px', fontWeight: 'bold', textTransform: 'uppercase' },
    timeline: { position: 'relative', height: '60px', marginBottom: '30px', margin: '0 10px' },
    timelineTrack: { position: 'absolute', top: '10px', bottom: '10px', left: 0, right: 0, background: 'rgba(255,255,255,0.05)', borderRadius: '30px', overflow: 'hidden', cursor: 'crosshair' },
    timelineMarker: { position: 'absolute', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', transform: 'translateX(-50%)', pointerEvents: 'none' },
    markerText: { fontSize: '0.75rem', color: 'rgba(255,255,255,0.5)', marginBottom: '4px' },
    markerLine: { width: '1px', flex: 1, background: 'rgba(255,255,255,0.1)' },
    busySlot: { position: 'absolute', top: 0, bottom: 0, background: '#e74c3c' },
    selectionSlot: { position: 'absolute', top: 0, bottom: 0, background: '#2ecc71', opacity: 0.8, border: '2px solid #fff', zIndex: 5 },
    selectionMarker: { position: 'absolute', top: 0, bottom: 0, width: '2px', background: 'var(--accent-gold)', zIndex: 10, boxShadow: '0 0 10px var(--accent-gold)' },
    resetTimeBtn: { background: 'none', border: '1px solid rgba(255,255,255,0.3)', color: '#fff', fontSize: '0.8rem', padding: '4px 12px', borderRadius: '4px', cursor: 'pointer', transition: 'all 0.2s' },
    chartHint: { fontSize: '0.85rem', color: 'rgba(255,255,255,0.5)', marginBottom: '15px', fontStyle: 'italic' },
    legend: { display: 'flex', gap: '20px', marginTop: '10px' },
    legendItem: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', color: 'rgba(255,255,255,0.6)' },
    legendBox: { width: '12px', height: '12px', borderRadius: '3px' },
    formFooter: { marginTop: '40px', display: 'flex', justifyContent: 'flex-end' },
    submitButton: { padding: '16px 40px', borderRadius: '12px', fontSize: '1.1rem', fontWeight: 'bold' },
    selectedCoursesList: { 
        marginTop: '12px', 
        display: 'flex', 
        flexDirection: 'column', 
        gap: '8px',
        maxHeight: '200px',
        overflowY: 'auto',
        paddingRight: '5px'
    },
    courseChip: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        background: 'rgba(212, 175, 55, 0.12)',
        border: '1px solid rgba(212, 175, 55, 0.25)',
        padding: '10px 14px',
        borderRadius: '10px',
        gap: '12px'
    },
    chipInfo: { display: 'flex', gap: '10px', alignItems: 'center' },
    chipCode: { fontWeight: 'bold', color: '#D4AF37', fontSize: '0.85rem' },
    chipName: { color: '#fff', fontSize: '0.9rem' },
    removeChipBtn: { 
        background: 'rgba(231, 76, 60, 0.2)', 
        border: 'none', 
        color: '#ff6b6b', 
        width: '24px', 
        height: '24px', 
        borderRadius: '12px', 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'center', 
        cursor: 'pointer',
        fontSize: '1.1rem'
    },
    excelSection: {
        textAlign: 'center',
        maxWidth: '900px',
        margin: '0 auto'
    },
    excelHeader: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: '16px',
        flexWrap: 'wrap',
        gap: '16px'
    },
    downloadButton: { 
        display: 'flex', 
        alignItems: 'center', 
        gap: '10px', 
        background: 'rgba(46, 204, 113, 0.1)', 
        border: '2px solid #2ecc71', 
        color: '#2ecc71', 
        padding: '10px 20px', 
        borderRadius: '8px', 
        cursor: 'pointer', 
        fontWeight: '600' 
    },
    description: {
        color: '#b8b8b8',
        marginBottom: '32px',
        fontSize: '1.05rem',
        lineHeight: '1.6'
    },
    uploadZone: {
        border: '3px dashed rgba(212, 175, 55, 0.4)',
        borderRadius: '16px',
        padding: '48px',
        marginBottom: '32px',
        background: 'rgba(255,255,255,0.02)',
        transition: 'all 0.3s ease'
    },
    uploadLabel: {
        display: 'inline-block',
        padding: '14px 28px',
        background: 'linear-gradient(135deg, #8B1538 0%, #a91d42 100%)',
        color: '#ffffff',
        borderRadius: '10px',
        cursor: 'pointer',
        fontSize: '1.1rem',
        fontWeight: '600',
        border: '2px solid #D4AF37',
        transition: 'all 0.3s ease'
    },
    fileInput: {
        display: 'none'
    },
    preview: {
        marginBottom: '32px',
        textAlign: 'left'
    },
    previewTitle: {
        fontSize: '1.4rem',
        fontWeight: '600',
        marginBottom: '16px',
        color: '#ffffff'
    },
    previewBox: {
        maxHeight: '250px',
        overflowY: 'auto',
        background: 'rgba(0,0,0,0.3)',
        padding: '16px',
        borderRadius: '10px',
        border: '1px solid rgba(255,255,255,0.1)'
    },
    previewContent: {
        fontSize: '0.95rem',
        color: '#d0d0d0',
        margin: 0
    },
    processButton: {
        marginTop: '24px',
        width: '100%',
        padding: '16px',
        fontSize: '1.1rem',
        fontWeight: '600'
    },
    summary: {
        textAlign: 'left',
        background: 'rgba(0,0,0,0.3)',
        padding: '32px',
        borderRadius: '12px',
        border: '1px solid rgba(255,255,255,0.1)'
    },
    summaryTitle: {
        marginTop: 0,
        marginBottom: '20px',
        fontSize: '1.5rem',
        fontWeight: '600',
        color: '#ffffff'
    },
    summarySuccess: {
        color: '#51cf66',
        fontSize: '1.1rem',
        marginBottom: '12px',
        fontWeight: '500'
    },
    summaryFailed: {
        color: '#ff6b6b',
        fontSize: '1.1rem',
        marginBottom: '20px',
        fontWeight: '500'
    },
    errorSection: {
        marginTop: '16px',
        maxHeight: '200px',
        overflowY: 'auto'
    },
    errorTitle: {
        color: '#ff6b6b',
        fontSize: '1.1rem',
        display: 'block',
        marginBottom: '12px'
    },
    errorList: {
        color: '#c0c0c0',
        fontSize: '1rem',
        lineHeight: '1.8'
    }
};

export default TimetableManagement;
