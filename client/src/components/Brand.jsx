import { Link } from 'react-router-dom';

export default function Brand({ showDepartment = false }) {
  return (
    <Link aria-label=".ed home" className="brand-lockup" to="/">
      <span className="brand-word">.ed</span>
      {showDepartment && <span className="brand-department">Computer Science Department</span>}
    </Link>
  );
}
