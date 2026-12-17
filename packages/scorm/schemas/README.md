# Lược đồ XSD SCORM

Các tệp XSD chính thức của IMS Global (Content Packaging, Simple Sequencing, LOM) và ADL (adlcp, adlseq, adlnav)
cho **SCORM 1.2** (`scorm12/`) và **SCORM 2004 3rd Edition** (`scorm2004/`).

Nguồn: lấy nguyên vẹn từ các gói mẫu của Rustici Software (scorm.com "Golf examples", CC BY 3.0) được Moodle
đưa vào `mod/scorm/tests/packages/` (RuntimeMinimumCalls_SCORM12.zip, RuntimeBasicCalls_SCORM20043rdEdition.zip).
Bản quyền từng lược đồ ghi trong đầu tệp (IMS Global Learning Consortium, ADL). Các lược đồ này được phân phối
kèm mọi gói SCORM theo thông lệ; phần mềm dùng chúng để:
1. đóng kèm vào gói xuất (LMS/công cụ kiểm tra tìm theo `xsi:schemaLocation`);
2. kiểm tra hợp lệ `imsmanifest.xml` trong test tự động (`xmllint --schema`).

Không sửa nội dung các tệp này.
