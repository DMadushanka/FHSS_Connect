import React, { useState, useEffect } from 'react';
import { courseService, miscService, firestoreService } from '../../services/firestore';
import { authService } from '../../services/auth';
import { FaBook, FaBookOpen, FaTrash, FaPlus, FaSearch, FaArrowLeft, FaBuilding, FaDownload } from 'react-icons/fa';
import { useNavigate } from 'react-router-dom';
import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';

const ManageCourses = () => {
    const [courses, setCourses] = useState([]);
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState({ type: '', text: '' });

    // Course CRUD State
    const [courseSearch, setCourseSearch] = useState('');
    const [editingCourse, setEditingCourse] = useState(null);
    const [courseForm, setCourseForm] = useState({ code: '', name: '', departmentId: '', departmentName: '' });
    const [courseUploadSummary, setCourseUploadSummary] = useState(null);
    const [departments, setDepartments] = useState([]);
    const [userRole, setUserRole] = useState(null);
    const [userDeptId, setUserDeptId] = useState(null);
    const navigate = useNavigate();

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
        
        const depts = await miscService.getDepartments();
        setDepartments(depts);

        if (role === 'Department_Admin') {
            const fullUser = await firestoreService.getDoc('users', user.uid);
            setUserDeptId(fullUser?.departmentId);
            setCourseForm(prev => ({ ...prev, departmentId: fullUser?.departmentId, departmentName: fullUser?.department || fullUser?.departmentName }));
            loadCourses(fullUser?.departmentId);
        } else {
            loadCourses();
        }
    };

    const loadCourses = async (deptId = null) => {
        let data = await courseService.getAllCourses();
        if (deptId) {
            data = data.filter(c => c.departmentId === deptId);
        }
        setCourses(data);
    };

    const handleCourseSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            if (editingCourse) {
                await courseService.updateCourse(editingCourse.id, courseForm);
                setMessage({ type: 'success', text: 'Course updated successfully' });
            } else {
                await courseService.addCourse(courseForm);
                setMessage({ type: 'success', text: 'Course added successfully' });
            }
            setCourseForm({ code: '', name: '', departmentId: userDeptId || '', departmentName: '' });
            setEditingCourse(null);
            loadCourses(userDeptId);
        } catch (error) {
            setMessage({ type: 'error', text: error.message });
        } finally {
            setLoading(false);
        }
    };

    const handleEditCourse = (course) => {
        setEditingCourse(course);
        setCourseForm({ 
            code: course.code, 
            name: course.name,
            departmentId: course.departmentId || '',
            departmentName: course.departmentName || ''
        });
        // Scroll to top or form
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleDeleteCourse = async (id) => {
        if (!window.confirm('Are you sure you want to delete this course?')) return;
        setLoading(true);
        try {
            await courseService.deleteCourse(id);
            setMessage({ type: 'success', text: 'Course deleted successfully' });
            loadCourses(userDeptId);
        } catch (error) {
            setMessage({ type: 'error', text: error.message });
        } finally {
            setLoading(false);
        }
    };

    const downloadCourseExcelTemplate = async () => {
        try {
            if (departments.length === 0) {
                alert('Warning: No departments found. Please ensure departments are configured first.');
            }
            const workbook = new ExcelJS.Workbook();
            const worksheet = workbook.addWorksheet('Courses_Template');

            // Header Row
            worksheet.getRow(1).values = ['Unit No.', 'Description', 'Department'];
            worksheet.getRow(1).font = { bold: true };
            
            // Define columns width
            worksheet.columns = [
                { key: 'code', width: 15 },
                { key: 'name', width: 35 },
                { key: 'department', width: 40 }
            ];

            // Add departments sheet for dropdown validation
            const deptsList = departments.map(d => d.name);
            if (deptsList.length > 0) {
                const deptsSheet = workbook.addWorksheet('Departments');
                deptsList.forEach((dept, index) => {
                    deptsSheet.getCell(`A${index + 1}`).value = dept;
                });
                deptsSheet.state = 'hidden';

                // Add validation for 100 rows
                for (let row = 2; row <= 101; row++) {
                    worksheet.getCell(`C${row}`).dataValidation = {
                        type: 'list',
                        allowBlank: false,
                        formulae: [`Departments!$A$1:$A$${deptsList.length}`],
                        showErrorMessage: true,
                        errorStyle: 'error',
                        errorTitle: 'Invalid Department',
                        error: 'Please select a department from the dropdown list.'
                    };
                }
            }

            const buffer = await workbook.xlsx.writeBuffer();
            const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'Course_Templates.xlsx';
            link.click();
            window.URL.revokeObjectURL(url);
        } catch (err) {
            console.error('Error generating template:', err);
            alert('Failed to generate template: ' + err.message);
        }
    };

    const handleCourseFileUpload = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = async (evt) => {
            setLoading(true);
            setCourseUploadSummary(null);
            try {
                const bstr = evt.target.result;
                const wb = XLSX.read(bstr, { type: 'binary' });
                const wsname = wb.SheetNames[0];
                const ws = wb.Sheets[wsname];
                const data = XLSX.utils.sheet_to_json(ws);

                if (!data || data.length === 0) {
                    setCourseUploadSummary({ success: 0, message: 'The Excel file is empty or missing data rows.' });
                    return;
                }

                const newCourses = [];
                let skipped = 0;

                for (let i = 0; i < data.length; i++) {
                    const row = data[i];
                    // Columns: Unit No., Description, Department
                    const code = row['Unit No.'] || row['Unit No'] || row['Code'] || row['Course Code'];
                    const name = row['Description'] || row['Name'] || row['Course Name'];
                    const deptName = row['Department'] || row['Faculty'] || row['Dept'];

                    if (code && name && deptName) {
                        const dept = departments.find(d => 
                            d.name.trim().toLowerCase() === String(deptName).trim().toLowerCase()
                        );
                        newCourses.push({ 
                            code: String(code).trim(), 
                            name: String(name).trim(), 
                            departmentName: dept ? dept.name : String(deptName).trim(),
                            departmentId: dept ? dept.id : 'unknown',
                            source: 'bulk'
                        });
                    } else {
                        skipped++;
                    }
                }

                if (newCourses.length > 0) {
                    let count = 0;
                    for (const c of newCourses) {
                        await courseService.addCourse(c);
                        count++;
                    }
                    setCourseUploadSummary({ 
                        success: count, 
                        message: `Successfully processed ${count} courses.${skipped > 0 ? ` Skipped ${skipped} invalid rows.` : ''}` 
                    });
                    loadCourses(userDeptId);
                } else {
                    setCourseUploadSummary({ success: 0, message: 'No valid courses found. Ensure columns are named exactly: Unit No., Description, Department' });
                }
            } catch (err) {
                console.error('Import error:', err);
                setCourseUploadSummary({ success: 0, message: `Error: ${err.message}` });
            } finally {
                setLoading(false);
            }
        };
        reader.onerror = () => setCourseUploadSummary({ success: 0, message: 'Failed to read file.' });
        reader.readAsBinaryString(file);
    };

    const styles = {
        container: {
            padding: '24px',
            maxWidth: '1200px',
            margin: '0 auto',
            color: '#e0e0e0',
            fontFamily: "'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
        },
        header: {
            textAlign: 'center',
            marginBottom: '40px',
            position: 'relative'
        },
        title: {
            fontSize: '2.5rem',
            color: '#ffffff',
            margin: '0 0 10px 0',
            textShadow: '0 4px 6px rgba(0,0,0,0.3)',
            background: 'linear-gradient(to right, #D4AF37, #F2C94C)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent'
        },
        input: {
            width: '100%',
            padding: '14px 16px',
            borderRadius: '10px',
            border: '2px solid rgba(212, 175, 55, 0.4)',
            background: 'rgba(255, 255, 255, 0.95)',
            color: '#1a1a1a',
            fontSize: '1.05rem',
            outline: 'none',
            boxSizing: 'border-box',
            transition: 'all 0.3s ease'
        },
        submitButton: {
            width: '100%',
            padding: '12px 24px',
            fontSize: '1rem',
            fontWeight: '600',
            border: 'none',
            borderRadius: '8px',
            background: 'linear-gradient(135deg, #2ecc71 0%, #27ae60 100%)',
            color: 'white',
            cursor: 'pointer',
            marginTop: '8px'
        },
        deleteButton: {
            padding: '6px 12px',
            borderRadius: '6px',
            border: 'none',
            background: 'rgba(231, 76, 60, 0.2)',
            color: '#e74c3c',
            cursor: 'pointer',
            fontSize: '0.9rem'
        },
        glassPanel: {
            background: 'rgba(0, 0, 0, 0.4)',
            backdropFilter: 'blur(12px)',
            borderRadius: '20px',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.37)',
            padding: '30px'
        }
    };

    return (
        <main style={styles.container}>
            <header style={styles.header}>
                <div style={{ position: 'absolute', left: 0, top: '10px' }}>
                    <button onClick={() => navigate('/admin')} style={{ background: 'none', border: 'none', color: 'white', cursor: 'pointer', fontSize: '1.2rem' }}><FaArrowLeft /></button>
                </div>
                <h1 style={styles.title}>Manage Courses</h1>
                {userDeptId && <div style={{ color: 'var(--accent-gold)', fontWeight: 'bold' }}>Department: {courseForm.departmentName}</div>}
            </header>

            <div style={styles.glassPanel}>
                {message.text && (
                    <div style={{
                        padding: '15px',
                        marginBottom: '20px',
                        borderRadius: '8px',
                        background: message.type === 'error' ? 'rgba(231, 76, 60, 0.2)' : 'rgba(46, 204, 113, 0.2)',
                        color: message.type === 'error' ? '#ff6b6b' : '#2ecc71',
                        border: `1px solid ${message.type === 'error' ? '#e74c3c' : '#2ecc71'}`
                    }}>
                        {message.text}
                    </div>
                )}

                {/* Add/Edit Form */}
                <div style={{ background: 'rgba(255, 255, 255, 0.05)', padding: '20px', borderRadius: '12px', marginBottom: '30px', border: '1px solid rgba(255, 255, 255, 0.1)' }}>
                    <h3 style={{ fontSize: '1.2rem', marginBottom: '15px', color: '#D4AF37' }}>
                        {editingCourse ? 'Edit Course' : 'Add New Course'}
                    </h3>
                    <form onSubmit={handleCourseSubmit} style={{ display: 'grid', gridTemplateColumns: userRole === 'Department_Admin' ? '1fr 2fr auto' : '1fr 2fr 1fr auto', gap: '15px', alignItems: 'end' }}>
                        <div>
                            <label style={{ display: 'block', marginBottom: '8px', color: '#ccc' }}>Course Code</label>
                            <input
                                type="text"
                                value={courseForm.code}
                                onChange={e => setCourseForm({ ...courseForm, code: e.target.value })}
                                style={styles.input}
                                placeholder="e.g. ANT 1213"
                                required
                            />
                        </div>
                        <div>
                            <label style={{ display: 'block', marginBottom: '8px', color: '#ccc' }}>Course Name</label>
                            <input
                                type="text"
                                value={courseForm.name}
                                onChange={e => setCourseForm({ ...courseForm, name: e.target.value })}
                                style={styles.input}
                                placeholder="e.g. Introduction to Anthropology"
                                required
                            />
                        </div>
                        {userRole !== 'Department_Admin' && (
                            <div>
                                <label style={{ display: 'block', marginBottom: '8px', color: '#ccc' }}>Department</label>
                                <select
                                    value={courseForm.departmentId}
                                    onChange={e => {
                                        const dept = departments.find(d => d.id === e.target.value);
                                        setCourseForm({ ...courseForm, departmentId: e.target.value, departmentName: dept?.name || '' });
                                    }}
                                    style={styles.input}
                                    required
                                >
                                    <option value="">Select Department</option>
                                    {departments.map(dept => (
                                        <option key={dept.id} value={dept.id}>{dept.name}</option>
                                    ))}
                                </select>
                            </div>
                        )}
                        <div style={{ display: 'flex', gap: '10px' }}>
                            {editingCourse && (
                                <button
                                    type="button"
                                    onClick={() => { setEditingCourse(null); setCourseForm({ code: '', name: '' }); }}
                                    style={{ ...styles.submitButton, background: '#7f8c8d' }}
                                >
                                    Cancel
                                </button>
                            )}
                            <button
                                type="submit"
                                style={styles.submitButton}
                                disabled={loading}
                            >
                                {editingCourse ? 'Update' : 'Add'}
                            </button>
                        </div>
                    </form>
                </div>

                {/* Search and List */}
                <div style={{ display: 'flex', gap: '20px', marginBottom: '20px', alignItems: 'center' }}>
                    <div style={{ position: 'relative', flex: 1 }}>
                        <FaSearch style={{ position: 'absolute', left: '15px', top: '15px', color: '#666' }} />
                        <input
                            type="text"
                            placeholder="Search courses..."
                            value={courseSearch}
                            onChange={e => setCourseSearch(e.target.value)}
                            style={{ ...styles.input, paddingLeft: '40px' }}
                        />
                    </div>
                </div>

                {/* Import Section */}
                <details style={{ marginBottom: '20px', background: 'rgba(0,0,0,0.2)', padding: '15px', borderRadius: '8px' }}>
                    <summary style={{ cursor: 'pointer', color: '#aaa' }}>Bulk Import from Excel</summary>
                    <div style={{ marginTop: '15px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '15px' }}>
                        <p style={{ color: '#bbb', margin: 0, fontSize: '0.95rem' }}>
                            Upload an Excel file (.xlsx) with columns: <code>Unit No.</code>, <code>Description</code>, and <code>Department</code>.
                        </p>
                        <div style={{ display: 'flex', gap: '15px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' }}>
                            <button
                                type="button"
                                onClick={downloadCourseExcelTemplate}
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '8px',
                                    background: 'rgba(212, 175, 55, 0.15)',
                                    border: '1px solid #D4AF37',
                                    color: '#D4AF37',
                                    padding: '8px 16px',
                                    borderRadius: '6px',
                                    cursor: 'pointer',
                                    fontWeight: '600',
                                    transition: 'all 0.3s ease'
                                }}
                            >
                                <FaDownload size={14} /> Download Excel Template
                            </button>
                            
                            <input
                                type="file"
                                accept=".xlsx, .xls"
                                onChange={handleCourseFileUpload}
                                style={{
                                    color: '#ccc',
                                    border: '1px dashed rgba(255,255,255,0.2)',
                                    padding: '8px 12px',
                                    borderRadius: '6px',
                                    background: 'rgba(255,255,255,0.02)',
                                    cursor: 'pointer'
                                }}
                            />
                        </div>
                        {courseUploadSummary && (
                            <div style={{
                                width: '100%',
                                maxWidth: '600px',
                                padding: '10px',
                                borderRadius: '8px',
                                background: courseUploadSummary.success > 0 ? 'rgba(46, 204, 113, 0.2)' : 'rgba(231, 76, 60, 0.2)',
                                color: courseUploadSummary.success > 0 ? '#2ecc71' : '#e74c3c',
                                border: `1px solid ${courseUploadSummary.success > 0 ? '#2ecc71' : '#e74c3c'}`
                            }}>
                                {courseUploadSummary.message}
                            </div>
                        )}
                    </div>
                </details>

                <h3 style={{ color: '#eee', marginTop: '30px' }}>
                    Course Catalog ({courses.filter(c =>
                        c.code.toLowerCase().includes(courseSearch.toLowerCase()) ||
                        c.name.toLowerCase().includes(courseSearch.toLowerCase())
                    ).length})
                </h3>

                <div style={{ maxHeight: '500px', overflowY: 'auto', background: 'rgba(0,0,0,0.2)', padding: '10px', borderRadius: '8px' }}>
                    {courses.length > 0 ? (
                        <table style={{ width: '100%', borderCollapse: 'collapse', color: '#ddd' }}>
                            <thead style={{ position: 'sticky', top: 0, background: '#2c3e50', zIndex: 1 }}>
                                <tr style={{ borderBottom: '1px solid #444' }}>
                                    <th style={{ textAlign: 'left', padding: '12px' }}>Code</th>
                                    <th style={{ textAlign: 'left', padding: '12px' }}>Name</th>
                                    <th style={{ textAlign: 'right', padding: '12px' }}>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {courses.filter(c =>
                                    c.code.toLowerCase().includes(courseSearch.toLowerCase()) ||
                                    c.name.toLowerCase().includes(courseSearch.toLowerCase())
                                ).map((c, i) => (
                                    <tr key={c.id || i} style={{ borderBottom: '1px solid #333', background: i % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.02)' }}>
                                        <td style={{ padding: '12px', fontWeight: 'bold', color: '#D4AF37' }}>{c.code}</td>
                                        <td style={{ padding: '12px' }}>
                                            <div>{c.name}</div>
                                            {c.departmentName && <div style={{ fontSize: '0.75rem', color: '#888', display: 'flex', alignItems: 'center', gap: '4px' }}><FaBuilding size={10} /> {c.departmentName}</div>}
                                        </td>
                                        <td style={{ padding: '12px', textAlign: 'right' }}>
                                            <button
                                                onClick={() => handleEditCourse(c)}
                                                style={{ background: 'none', border: 'none', color: '#3498db', cursor: 'pointer', marginRight: '15px' }}
                                            >
                                                Edit
                                            </button>
                                            <button
                                                onClick={() => handleDeleteCourse(c.id)}
                                                style={{ background: 'none', border: 'none', color: '#e74c3c', cursor: 'pointer' }}
                                            >
                                                <FaTrash />
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    ) : (
                        <div style={{ padding: '20px', textAlign: 'center', color: '#aaa' }}>No courses found. Add or import them.</div>
                    )}
                </div>
            </div>
        </main>
    );
};

export default ManageCourses;
