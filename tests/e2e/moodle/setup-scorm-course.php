<?php
// Tạo khóa học thử + tài khoản học sinh + hoạt động SCORM từ các gói .zip do EDU INTERACTIVE xuất ra.
// Chạy bằng PHP CLI trong thư mục Moodle:  php setup-scorm-course.php <moodle_dir> <zip1> [zip2 ...]
// In ra JSON: {"courseid":..,"student":"..","activities":[{"cmid":..,"scormid":..,"version":"..","file":".."}]}
define('CLI_SCRIPT', true);
$moodledir = $argv[1] ?? '';
require($moodledir . '/config.php');
require_once($CFG->dirroot . '/course/lib.php');
require_once($CFG->dirroot . '/course/modlib.php');
require_once($CFG->dirroot . '/user/lib.php');
require_once($CFG->dirroot . '/lib/enrollib.php');
require_once($CFG->dirroot . '/mod/scorm/lib.php');
require_once($CFG->dirroot . '/mod/scorm/locallib.php');

\core\session\manager::set_user(get_admin());

$shortname = 'EDUSCORM' . time();
$course = create_course((object)['fullname' => 'Kiểm thử SCORM EDU INTERACTIVE', 'shortname' => $shortname, 'category' => 1, 'format' => 'topics', 'numsections' => 1]);

$username = 'hocsinh' . time();
$password = 'HocSinh#2026x';
$userid = user_create_user((object)[
    'username' => $username, 'password' => $password, 'firstname' => 'Học', 'lastname' => 'Sinh',
    'email' => $username . '@example.invalid', 'auth' => 'manual', 'confirmed' => 1, 'mnethostid' => $CFG->mnet_localhost_id,
]);
$enrol = enrol_get_plugin('manual');
$instance = $DB->get_record('enrol', ['courseid' => $course->id, 'enrol' => 'manual'], '*', MUST_EXIST);
$studentrole = $DB->get_field('role', 'id', ['shortname' => 'student'], MUST_EXIST);
$enrol->enrol_user($instance, $userid, $studentrole);

$fs = get_file_storage();
$usercontext = context_user::instance(get_admin()->id);
$activities = [];
foreach (array_slice($argv, 2) as $zip) {
    $draftid = file_get_unused_draft_itemid();
    $fs->create_file_from_pathname([
        'contextid' => $usercontext->id, 'component' => 'user', 'filearea' => 'draft', 'itemid' => $draftid,
        'filepath' => '/', 'filename' => basename($zip),
    ], $zip);
    $mi = (object)[
        'modulename' => 'scorm', 'module' => $DB->get_field('modules', 'id', ['name' => 'scorm']), 'course' => $course->id,
        'section' => 1, 'visible' => 1, 'name' => basename($zip), 'intro' => '', 'introformat' => FORMAT_HTML,
        'scormtype' => SCORM_TYPE_LOCAL, 'packagefile' => $draftid,
        'popup' => 0, 'width' => 100, 'height' => 800, 'skipview' => 2, 'hidebrowse' => 1, 'hidetoc' => 3, 'nav' => 0,
        'displayattemptstatus' => 1, 'displaycoursestructure' => 0, 'maxattempt' => 0, 'grademethod' => GRADEHIGHEST,
        'whatgrade' => 0, 'maxgrade' => 100, 'forcenewattempt' => 0, 'lastattemptlock' => 0, 'forcecompleted' => 0,
        'auto' => 0, 'updatefreq' => 0, 'completionstatusallscos' => 0, 'cmidnumber' => '', 'grade' => 100,
    ];
    $mi = add_moduleinfo($mi, $course);
    $scorm = $DB->get_record('scorm', ['id' => $mi->instance], '*', MUST_EXIST);
    $activities[] = ['cmid' => (int)$mi->coursemodule, 'scormid' => (int)$scorm->id, 'version' => $scorm->version, 'file' => basename($zip)];
}
echo json_encode(['courseid' => (int)$course->id, 'student' => $username, 'password' => $password, 'userid' => (int)$userid, 'activities' => $activities]), "\n";
