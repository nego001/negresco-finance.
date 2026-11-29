#!/usr/bin/env python3
"""M194 disposable PostgreSQL checkpoint CAS integration; no live authority."""
from concurrent.futures import ThreadPoolExecutor
from sec05d_multi_connection_smoke import psql, token, require

S = "negresco_m194_checkpoint_lab"
A = "19400000-0000-4000-8000-000000000001"
B = "19400000-0000-4000-8000-000000000002"
C = "19400000-0000-4000-8000-000000000003"
def op(n):
    return f"19400000-0000-4000-8000-{n:012d}"

def statement(account, operation, generation=0, before="0", rows=1, operations=1, after="1"):
    return (f"SELECT {S}.advance_fixture_only('{account}'::uuid,'{operation}'::uuid,"
            f"{generation},{token(before)},{rows},{operations},{token(after)})")

def advance(*args, **kw):
    return psql(statement(*args, **kw))

def snapshot(account):
    return psql(f"""SELECT generation||':'||row_count||':'||operation_count||':'||
      encode(digest,'hex')||':'||(SELECT count(*) FROM {S}.receipts r WHERE r.account_id=h.account_id)
      FROM {S}.heads h WHERE account_id='{account}'::uuid""")

def state(generation, rows, operations, digest, receipts):
    return f"{generation}:{rows}:{operations}:{digest*64}:{receipts}"

def run():
    psql(f"INSERT INTO {S}.heads VALUES ('{A}',0,0,0,{token('0')}),('{B}',0,0,0,{token('0')})")
    require("RECORDED_FIXTURE_ONLY", psql("BEGIN; "+statement(A,op(1))+"; ROLLBACK;"), "rollback candidate")
    require(state(0,0,0,"0",0),snapshot(A),"atomic rollback")
    require("DENY_UNKNOWN_ACCOUNT",advance(C,op(1)),"unknown account")
    require("DENY_INVALID",advance(A,op(1),after="0"),"unchanged digest")
    require("DENY_STALE_HEAD",advance(A,op(1),before="f"),"wrong predecessor")
    with ThreadPoolExecutor(max_workers=8) as ex:
        results=list(ex.map(lambda _: advance(A,op(1)),range(8)))
    assert results.count("RECORDED_FIXTURE_ONLY")==1,results
    assert results.count("ALREADY_RECORDED_NO_GRANT")==7,results
    require(state(1,1,1,"1",1),snapshot(A),"one durable receipt")
    require("DENY_IDENTITY_CONFLICT",advance(A,op(1),after="2"),"conflicting replay")
    require("DENY_STALE_HEAD",advance(A,op(2)),"stale generation")
    require("DENY_NON_APPEND",advance(A,op(2),1,"1",1,1,"2"),"nonappend")
    require("DENY_NON_APPEND",advance(A,op(2),1,"1",2,0,"2"),"operation count regression")
    with ThreadPoolExecutor(max_workers=2) as ex:
        a=ex.submit(advance,A,op(2),1,"1",2,2,"2")
        b=ex.submit(advance,A,op(3),1,"1",2,2,"3")
        results=[a.result(),b.result()]
    assert sorted(results)==["DENY_STALE_HEAD","RECORDED_FIXTURE_ONLY"],results
    winner="2" if results[0]=="RECORDED_FIXTURE_ONLY" else "3"
    require(state(2,2,2,winner,2),snapshot(A),"one winner for competing identities")
    require("ALREADY_RECORDED_NO_GRANT",advance(A,op(1)),"historical receipt not current grant")
    require(state(2,2,2,winner,2),snapshot(A),"replay does not advance current head")
    require("RECORDED_FIXTURE_ONLY",advance(B,op(1)),"independent account")
    require(state(1,1,1,"1",1),snapshot(B),"isolated account state")
    print("PASS (LAB): M194 PostgreSQL financial checkpoint CAS, rollback, eight identical concurrent requests, competing identities, stale and replay")
    print("LIMIT: synthetic digests only; no Android link, authentication, independently durable authority or authorization")

if __name__=="__main__":
    run()
