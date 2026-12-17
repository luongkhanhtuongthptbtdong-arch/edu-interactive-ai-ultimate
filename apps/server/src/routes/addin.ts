import express, { type Express, type Request } from 'express';
import type { AppContext } from '../lib/context.js';

/**
 * PowerPoint Add-in (Office.js): task pane tĩnh tại /addin/ + manifest XML sinh từ PUBLIC_BASE_URL.
 * Office bắt buộc add-in chạy qua HTTPS (trừ khi phát triển trên https://localhost có chứng chỉ tin cậy).
 */

/** Mã định danh add-in mặc định (GUID cố định để cập nhật manifest không tạo add-in mới). */
export const DEFAULT_ADDIN_ID = '6f1d7a52-3c0e-4b8a-9e2f-5d4c1b7a9e30';
export const ADDIN_VERSION = '1.0.0.0';

/** Các host Office trên web được phép nhúng task pane (iframe). PowerPoint trên máy tính không dùng iframe. */
export const OFFICE_FRAME_ANCESTORS = [
  "'self'",
  'https://*.officeapps.live.com',
  'https://*.office.com',
  'https://*.office365.com',
  'https://*.microsoft365.com',
  'https://*.cloud.microsoft',
  'https://*.sharepoint.com',
];

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Kiểm tra địa chỉ dùng được cho add-in: phải là https (Office từ chối http). Trả thông báo lỗi hoặc null. */
export function addinBaseUrlProblem(base: string | undefined): string | null {
  if (!base) return 'Máy chủ chưa đặt PUBLIC_BASE_URL (địa chỉ HTTPS công khai), nên chưa tạo được manifest cho PowerPoint Add-in.';
  let u: URL;
  try {
    u = new URL(base);
  } catch {
    return 'PUBLIC_BASE_URL không hợp lệ.';
  }
  if (u.protocol !== 'https:') return `PowerPoint chỉ nạp add-in qua HTTPS, nhưng PUBLIC_BASE_URL đang là ${u.protocol.replace(':', '')}. Hãy cấu hình HTTPS (xem DEPLOYMENT.md).`;
  return null;
}

/** Manifest XML (add-in only manifest, TaskPaneApp) cho PowerPoint: nút trên thẻ Home mở task pane. */
export function addinManifest(baseUrl: string, id: string = DEFAULT_ADDIN_ID): string {
  const base = baseUrl.replace(/\/+$/, '');
  const origin = new URL(base).origin;
  const u = (p: string) => esc(`${base}/addin/${p}`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<OfficeApp xmlns="http://schemas.microsoft.com/office/appforoffice/1.1"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xmlns:bt="http://schemas.microsoft.com/office/officeappbasictypes/1.0"
  xsi:type="TaskPaneApp">
  <Id>${esc(id)}</Id>
  <Version>${ADDIN_VERSION}</Version>
  <ProviderName>EDU INTERACTIVE</ProviderName>
  <DefaultLocale>vi-VN</DefaultLocale>
  <DisplayName DefaultValue="EDU INTERACTIVE"/>
  <Description DefaultValue="Điều khiển lớp học tương tác, chèn slide mã vào lớp + QR, câu hỏi và công thức vào bài trình chiếu."/>
  <IconUrl DefaultValue="${u('icon-32.png')}"/>
  <HighResolutionIconUrl DefaultValue="${u('icon-64.png')}"/>
  <SupportUrl DefaultValue="${u('help.html')}"/>
  <AppDomains>
    <AppDomain>${esc(origin)}</AppDomain>
  </AppDomains>
  <Hosts>
    <Host Name="Presentation"/>
  </Hosts>
  <DefaultSettings>
    <SourceLocation DefaultValue="${u('index.html')}"/>
  </DefaultSettings>
  <Permissions>ReadWriteDocument</Permissions>
  <VersionOverrides xmlns="http://schemas.microsoft.com/office/taskpaneappversionoverrides" xsi:type="VersionOverridesV1_0">
    <Hosts>
      <Host xsi:type="Presentation">
        <DesktopFormFactor>
          <GetStarted>
            <Title resid="Edu.GetStarted.Title"/>
            <Description resid="Edu.GetStarted.Description"/>
            <LearnMoreUrl resid="Edu.Help.Url"/>
          </GetStarted>
          <FunctionFile resid="Edu.Commands.Url"/>
          <ExtensionPoint xsi:type="PrimaryCommandSurface">
            <OfficeTab id="TabHome">
              <Group id="Edu.Group">
                <Label resid="Edu.Group.Label"/>
                <Icon>
                  <bt:Image size="16" resid="Edu.Icon.16"/>
                  <bt:Image size="32" resid="Edu.Icon.32"/>
                  <bt:Image size="80" resid="Edu.Icon.80"/>
                </Icon>
                <Control xsi:type="Button" id="Edu.TaskpaneButton">
                  <Label resid="Edu.Button.Label"/>
                  <Supertip>
                    <Title resid="Edu.Button.Label"/>
                    <Description resid="Edu.Button.Tooltip"/>
                  </Supertip>
                  <Icon>
                    <bt:Image size="16" resid="Edu.Icon.16"/>
                    <bt:Image size="32" resid="Edu.Icon.32"/>
                    <bt:Image size="80" resid="Edu.Icon.80"/>
                  </Icon>
                  <Action xsi:type="ShowTaskpane">
                    <TaskpaneId>EduInteractiveTaskpane</TaskpaneId>
                    <SourceLocation resid="Edu.Taskpane.Url"/>
                  </Action>
                </Control>
              </Group>
            </OfficeTab>
          </ExtensionPoint>
        </DesktopFormFactor>
      </Host>
    </Hosts>
    <Resources>
      <bt:Images>
        <bt:Image id="Edu.Icon.16" DefaultValue="${u('icon-16.png')}"/>
        <bt:Image id="Edu.Icon.32" DefaultValue="${u('icon-32.png')}"/>
        <bt:Image id="Edu.Icon.80" DefaultValue="${u('icon-80.png')}"/>
      </bt:Images>
      <bt:Urls>
        <bt:Url id="Edu.Commands.Url" DefaultValue="${u('commands.html')}"/>
        <bt:Url id="Edu.Taskpane.Url" DefaultValue="${u('index.html')}"/>
        <bt:Url id="Edu.Help.Url" DefaultValue="${u('help.html')}"/>
      </bt:Urls>
      <bt:ShortStrings>
        <bt:String id="Edu.GetStarted.Title" DefaultValue="EDU INTERACTIVE đã sẵn sàng"/>
        <bt:String id="Edu.Group.Label" DefaultValue="EDU INTERACTIVE"/>
        <bt:String id="Edu.Button.Label" DefaultValue="Lớp học EDU"/>
      </bt:ShortStrings>
      <bt:LongStrings>
        <bt:String id="Edu.GetStarted.Description" DefaultValue="Bấm nút Lớp học EDU trên thẻ Home để mở bảng điều khiển."/>
        <bt:String id="Edu.Button.Tooltip" DefaultValue="Mở bảng điều khiển lớp học tương tác và chèn nội dung vào slide."/>
      </bt:LongStrings>
    </Resources>
  </VersionOverrides>
</OfficeApp>
`;
}

const hostOf = (req: Request) => {
  const host = req.get('host') ?? '';
  return /^[\w.-]+(:\d+)?$/.test(host) ? host : null;
};

/** Gắn /addin (task pane tĩnh) và /addin/manifest.xml vào ứng dụng. */
export function mountAddin(app: Express, ctx: AppContext, dir: string | null) {
  app.get('/addin/manifest.xml', (_req, res) => {
    const problem = addinBaseUrlProblem(ctx.config.PUBLIC_BASE_URL);
    if (problem) return res.status(409).type('text/plain; charset=utf-8').send(problem);
    res
      .type('application/xml; charset=utf-8')
      .setHeader('Content-Disposition', 'attachment; filename="edu-interactive-powerpoint-manifest.xml"')
      .send(addinManifest(ctx.config.PUBLIC_BASE_URL!, ctx.config.ADDIN_ID ?? DEFAULT_ADDIN_ID));
  });

  if (!dir) {
    app.get(['/addin', '/addin/', '/addin/index.html'], (_req, res) =>
      res.status(503).type('text/plain; charset=utf-8').send('Chưa cài task pane PowerPoint trên máy chủ: chạy "pnpm --filter @edu/powerpoint-addin build" hoặc đặt ADDIN_WEB_DIR.'),
    );
    return;
  }
  app.use('/addin', (req, res, next) => {
    const host = hostOf(req);
    const ws = host ? ` ws://${host} wss://${host}` : '';
    // Office.js phải nạp từ CDN Microsoft; task pane được nhúng (iframe) trong Office trên web.
    res.removeHeader('X-Frame-Options');
    res.setHeader(
      'Content-Security-Policy',
      `default-src 'self'; script-src 'self' https://appsforoffice.microsoft.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'${ws} https://appsforoffice.microsoft.com; frame-src https://appsforoffice.microsoft.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors ${OFFICE_FRAME_ANCESTORS.join(' ')}`,
    );
    res.setHeader('Cache-Control', req.path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    next();
  });
  app.use('/addin', express.static(dir, { index: 'index.html', fallthrough: true }));
}
