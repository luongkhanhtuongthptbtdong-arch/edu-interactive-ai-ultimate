import { createPool } from './pool.js';
import { migrate } from './migrate.js';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Thiếu biến môi trường DATABASE_URL');
  process.exit(1);
}
const db = createPool(url, 1);
migrate(db)
  .then((applied) => console.log(applied.length ? `Đã áp dụng ${applied.length} migration.` : 'Cơ sở dữ liệu đã ở phiên bản mới nhất.'))
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => db.end());
