import type { ScormVersion } from './schema.js';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface ManifestInput {
  version: ScormVersion;
  identifier: string;
  title: string;
  description: string;
  /** Tệp nội dung của SCO (đường dẫn tương đối, gồm cả index.html). */
  files: string[];
  /** Điểm Đạt 0–100, null nếu không có bài kiểm tra. */
  masteryPercent: number | null;
}

/** Danh sách tệp XSD đóng kèm gói (đường dẫn trong thư mục schemas/ của package). */
export const SCHEMA_FILES: Record<ScormVersion, string[]> = {
  '1.2': ['adlcp_rootv1p2.xsd', 'ims_xml.xsd', 'imscp_rootv1p1p2.xsd', 'imsmd_rootv1p2p1.xsd'],
  '2004': [
    'adlcp_v1p3.xsd', 'adlnav_v1p3.xsd', 'adlseq_v1p3.xsd', 'ims_xml.xsd', 'imscp_v1p1.xsd', 'imsss_v1p0.xsd',
    'imsss_v1p0auxresource.xsd', 'imsss_v1p0control.xsd', 'imsss_v1p0delivery.xsd', 'imsss_v1p0limit.xsd', 'imsss_v1p0objective.xsd',
    'imsss_v1p0random.xsd', 'imsss_v1p0rollup.xsd', 'imsss_v1p0seqrule.xsd', 'imsss_v1p0util.xsd', 'lom.xsd', 'xml.xsd',
    'common/anyElement.xsd', 'common/dataTypes.xsd', 'common/elementNames.xsd', 'common/elementTypes.xsd', 'common/rootElement.xsd',
    'common/vocabTypes.xsd', 'common/vocabValues.xsd', 'extend/strict.xsd', 'unique/strict.xsd', 'vocab/strict.xsd',
  ],
};

const fileList = (files: string[], indent: string) => files.map((f) => `${indent}<file href="${esc(f)}"/>`).join('\n');

/** imsmanifest.xml cho SCORM 1.2 (ADL SCORM CAM 1.2): một tổ chức, một SCO. */
export function manifest12(m: ManifestInput): string {
  const mastery = m.masteryPercent !== null ? `\n        <adlcp:masteryscore>${m.masteryPercent}</adlcp:masteryscore>` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="${esc(m.identifier)}" version="1.0"
  xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.imsproject.org/xsd/imscp_rootv1p1p2 imscp_rootv1p1p2.xsd http://www.imsglobal.org/xsd/imsmd_rootv1p2p1 imsmd_rootv1p2p1.xsd http://www.adlnet.org/xsd/adlcp_rootv1p2 adlcp_rootv1p2.xsd">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>1.2</schemaversion>
  </metadata>
  <organizations default="ORG-1">
    <organization identifier="ORG-1">
      <title>${esc(m.title)}</title>
      <item identifier="ITEM-1" identifierref="RES-1" isvisible="true">
        <title>${esc(m.title)}</title>${mastery}
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="RES-1" type="webcontent" adlcp:scormtype="sco" href="index.html">
${fileList(m.files, '      ')}
    </resource>
  </resources>
</manifest>
`;
}

/** imsmanifest.xml cho SCORM 2004 3rd Edition: một SCO, nội dung tự báo hoàn thành/đạt. */
export function manifest2004(m: ManifestInput): string {
  // Thứ tự con của imsss:sequencing theo XSD: ... objectives, randomizationControls, deliveryControls.
  const objectives =
    m.masteryPercent !== null
      ? `
          <imsss:objectives>
            <imsss:primaryObjective objectiveID="PRIMARYOBJ" satisfiedByMeasure="true">
              <imsss:minNormalizedMeasure>${(m.masteryPercent / 100).toFixed(2)}</imsss:minNormalizedMeasure>
            </imsss:primaryObjective>
          </imsss:objectives>`
      : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="${esc(m.identifier)}" version="1"
  xmlns="http://www.imsglobal.org/xsd/imscp_v1p1"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_v1p3"
  xmlns:adlseq="http://www.adlnet.org/xsd/adlseq_v1p3"
  xmlns:adlnav="http://www.adlnet.org/xsd/adlnav_v1p3"
  xmlns:imsss="http://www.imsglobal.org/xsd/imsss"
  xsi:schemaLocation="http://www.imsglobal.org/xsd/imscp_v1p1 imscp_v1p1.xsd http://www.adlnet.org/xsd/adlcp_v1p3 adlcp_v1p3.xsd http://www.adlnet.org/xsd/adlseq_v1p3 adlseq_v1p3.xsd http://www.adlnet.org/xsd/adlnav_v1p3 adlnav_v1p3.xsd http://www.imsglobal.org/xsd/imsss imsss_v1p0.xsd">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>2004 3rd Edition</schemaversion>
  </metadata>
  <organizations default="ORG-1">
    <organization identifier="ORG-1">
      <title>${esc(m.title)}</title>
      <item identifier="ITEM-1" identifierref="RES-1">
        <title>${esc(m.title)}</title>
        <imsss:sequencing>
${objectives}
          <imsss:deliveryControls completionSetByContent="true" objectiveSetByContent="true"/>
        </imsss:sequencing>
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="RES-1" type="webcontent" adlcp:scormType="sco" href="index.html">
${fileList(m.files, '      ')}
    </resource>
  </resources>
</manifest>
`;
}
