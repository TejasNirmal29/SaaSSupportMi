import { useEffect, useRef } from "react";
import { ApartmentOutlined, RightOutlined, ShopOutlined, TeamOutlined } from "@ant-design/icons";
import "./styles.css";

const icons = { INTERNAL: ApartmentOutlined, VENDOR: ShopOutlined, CUSTOMER: TeamOutlined };

export default function TicketCreateLayout({ options, value, onChange, children }) {
  const content = useRef(null);
  useEffect(() => { if (content.current) content.current.scrollTop = 0; }, [value]);

  return (
    <div className="ticket-create-layout">
      <nav className="ticket-type-nav" aria-label="Ticket types">
        <div className="ticket-type-nav__heading">Ticket type</div>
        {options.map(({ value: key, label }) => {
          const Icon = icons[key];
          return (
            <button key={key} type="button" className="ticket-type-nav__item"
              aria-current={value === key ? "true" : undefined} onClick={() => onChange(key)}>
              {Icon && <Icon aria-hidden="true" />}
              <span>{label}</span>
              <RightOutlined className="ticket-type-nav__arrow" aria-hidden="true" />
            </button>
          );
        })}
      </nav>
      <section ref={content} className="ticket-create-content" aria-label={`${options.find(o => o.value === value)?.label || "Ticket"} form`}>
        {children}
      </section>
    </div>
  );
}
