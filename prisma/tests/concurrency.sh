#!/usr/bin/env bash
# Real parallel sessions. Uses PG* environment variables. Run only against a disposable database.
# Output of each round stays in its own temporary directory.
set -u
q() { psql -X -q -At -v ON_ERROR_STOP=1 -c "$1" 2>&1; }
U=$(q "select gen_random_uuid()"); V=$(q "select gen_random_uuid()"); H=$(q "select gen_random_uuid()")
q "insert into users(id,phone,name,updated_at) values ('$U','+994'||lpad((random()*999999999)::bigint::text,9,'0'),'race',now())"
q "insert into venues(id,name,slug,category,district,address,description,updated_at) values ('$V','race','$V','LOUNGE','d','a','x',now())"
q "insert into halls(id,venue_id,name,max_capacity,base_rent_fee,photos,updated_at) values ('$H','$V','h',100,100,'[]',now())"
fail=0; tmp=
expect() { if [ "$2" = "$3" ]; then echo "PASS $1 ($3)"; else echo "FAIL $1: expected $2 got $3"; fail=1; fi; }
par() { n=$1; sql=$2; tmp=$(mktemp -d); for i in $(seq 1 "$n"); do q "${sql//%i/$i}" > "$tmp/$i" & done; wait; }
day() { echo "(current_date+$1)"; }

par 20 "select booking_id from istag_create_booking('$U','$H',$(day 30),'EVENING',10,'{}','race-%i')"
expect "20 parallel requests, one slot: bookings" 1 "$(q "select count(*) from bookings where hall_id='$H' and event_date=$(day 30)")"
expect "losers get a conflict error" 19 "$(grep -l 'artıq bron' "$tmp"/* | wc -l)"

par 10 "select booking_id from istag_create_booking('$U','$H',$(day 31),'DAY',10,'{}','same-key')"
expect "10 parallel retries with one key: bookings" 1 "$(q "select count(*) from bookings where hall_id='$H' and event_date=$(day 31)")"
expect "all retries succeed with same id" "10 1" "$(cat "$tmp"/* | grep -Ec '^[0-9a-f-]{36}$') $(sort -u "$tmp"/* | wc -l)"

B=$(q "select id from bookings where hall_id='$H' and event_date=$(day 31)")
par 10 "select payment_id from istag_confirm_payment('$B','x','tx-$B','pay-$B',30)"
expect "10 parallel identical webhooks: payments" 1 "$(q "select count(*) from payments where booking_id='$B'")"
expect "no webhook errored" 0 "$(grep -l ERROR "$tmp"/* | wc -l)"

P=$(q "select id from payments where booking_id='$B'")
par 10 "insert into refunds(id,payment_id,booking_id,amount,reason,status,updated_at) values (gen_random_uuid(),'$P','$B',10,'concurrent-refund','REQUESTED',now()) returning id"
expect "concurrent refund reservations never exceed payment (accepted)" 3 "$(grep -hE '^[0-9a-f-]{36}
  d=$(day $((100+i)))
  q "select istag_create_booking('$U','$H',$d,'DAY',10)" >/dev/null &
  q "insert into availability_calendar(id,hall_id,date,slot,status,updated_at) values (gen_random_uuid(),'$H',$d,'FULL_DAY','BLOCKED',now())" >/dev/null &
  wait
done
expect "block vs booking race x20: overlaps" 0 "$(q "select count(*) from bookings b join availability_calendar a on a.hall_id=b.hall_id and a.date=b.event_date where b.hall_id='$H' and a.status='BLOCKED' and b.status='HELD'")"

q "delete from refunds where booking_id in (select id from bookings where hall_id='$H'); delete from payments where booking_id in (select id from bookings where hall_id='$H'); delete from bookings where hall_id='$H'; delete from venues where id='$V'; delete from users where id='$U'" >/dev/null
exit $fail
 "$tmp"/* | wc -l)"
expect "concurrent refund aggregate is capped at captured amount" 30.00 "$(q "select coalesce(sum(amount),0) from refunds where payment_id='$P' and status <> 'REJECTED'")"

for i in $(seq 1 20); do
  d=$(day $((100+i)))
  q "select istag_create_booking('$U','$H',$d,'DAY',10)" >/dev/null &
  q "insert into availability_calendar(id,hall_id,date,slot,status,updated_at) values (gen_random_uuid(),'$H',$d,'FULL_DAY','BLOCKED',now())" >/dev/null &
  wait
done
expect "block vs booking race x20: overlaps" 0 "$(q "select count(*) from bookings b join availability_calendar a on a.hall_id=b.hall_id and a.date=b.event_date where b.hall_id='$H' and a.status='BLOCKED' and b.status='HELD'")"

q "delete from refunds where booking_id in (select id from bookings where hall_id='$H'); delete from payments where booking_id in (select id from bookings where hall_id='$H'); delete from bookings where hall_id='$H'; delete from venues where id='$V'; delete from users where id='$U'" >/dev/null
exit $fail
