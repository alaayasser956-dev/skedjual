import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { COUNTRY_CODES } from "@/lib/phone";

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Twemoji Mozilla",sans-serif';

/** Country code picker with the local number beside it. */
export function PhoneInput({ id, code, onCode, phone, onPhone }: { id: string; code: string; onCode: (v: string) => void; phone: string; onPhone: (v: string) => void }) {
  return (
    <div className="flex gap-2">
      <Select value={code} onValueChange={onCode}>
        <SelectTrigger className="rounded-xl w-[120px] shrink-0 [&>span]:line-clamp-none">
          <SelectValue>
            {(() => {
              const c = COUNTRY_CODES.find((x) => x.code === code);
              return c ? (
                <span className="flex items-center gap-1.5">
                  <span className="text-lg leading-none" style={{ fontFamily: EMOJI_FONT }}>{c.flag}</span>
                  <span className="font-medium">{c.code}</span>
                </span>
              ) : code;
            })()}
          </SelectValue>
        </SelectTrigger>
        <SelectContent className="max-h-72">
          {COUNTRY_CODES.map((c) => (
            <SelectItem key={c.code} value={c.code}>
              <span className="flex items-center gap-2">
                <span className="text-lg leading-none" style={{ fontFamily: EMOJI_FONT }}>{c.flag}</span>
                <span className="font-medium w-12">{c.code}</span>
                <span className="text-muted-foreground text-sm">{c.name}</span>
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        id={id}
        type="tel"
        required
        value={phone}
        onChange={(e) => onPhone(e.target.value)}
        className="rounded-xl flex-1"
      />
    </div>
  );
}
