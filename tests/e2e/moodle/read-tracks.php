<?php
// In ra JSON các giá trị CMI mà Moodle đã lưu cho một học sinh trong một hoạt động SCORM (lần làm mới nhất).
// php read-tracks.php <moodle_dir> <scormid> <userid>
define('CLI_SCRIPT', true);
require(($argv[1] ?? '') . '/config.php');
require_once($CFG->dirroot . '/mod/scorm/locallib.php');
$scormid = (int)$argv[2];
$userid = (int)$argv[3];
$sco = $DB->get_records_select('scorm_scoes', "scorm = ? AND launch <> ''", [$scormid]);
$sco = reset($sco);
$attempt = scorm_get_last_attempt($scormid, $userid);
$out = ['attempt' => $attempt, 'values' => []];
$tracks = scorm_get_tracks($sco->id, $userid, $attempt);
if ($tracks) {
    foreach ((array)$tracks as $k => $v) {
        if (is_scalar($v) && strpos($k, 'cmi.') === 0) $out['values'][$k] = (string)$v;
    }
    $out['status'] = $tracks->status ?? null;
    $out['score_raw'] = $tracks->score_raw ?? null;
}
require_once($CFG->libdir . '/gradelib.php');
$grades = grade_get_grades($sco->course ?? $DB->get_field('scorm', 'course', ['id' => $scormid]), 'mod', 'scorm', $scormid, $userid);
$item = $grades->items[0] ?? null;
$out['gradebook'] = $item && isset($item->grades[$userid]) ? $item->grades[$userid]->grade : null;
echo json_encode($out, JSON_UNESCAPED_UNICODE), "\n";
