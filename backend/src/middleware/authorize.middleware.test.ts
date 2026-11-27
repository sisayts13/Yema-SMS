import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Request, Response } from 'express'
import { requireRole, requireRoleForWrites } from './authorize.middleware'

type Outcome = { status?: number; body?: unknown; nextCalled: boolean }

function run(
  middleware: ReturnType<typeof requireRole>,
  method: string,
  role?: string,
): Outcome {
  const outcome: Outcome = { nextCalled: false }

  const req = { method } as Request
  const res = {
    locals: role ? { authUser: { id: '1', role } } : {},
    status(code: number) {
      outcome.status = code
      return this
    },
    json(body: unknown) {
      outcome.body = body
      return this
    },
  } as unknown as Response

  middleware(req, res, () => {
    outcome.nextCalled = true
  })

  return outcome
}

test('requireRole lets a listed role through', () => {
  const result = run(requireRole('school_admin', 'accountant'), 'POST', 'accountant')
  assert.equal(result.nextCalled, true)
  assert.equal(result.status, undefined)
})

test('requireRole rejects an unlisted role with 403', () => {
  const result = run(requireRole('school_admin', 'accountant'), 'GET', 'teacher')
  assert.equal(result.nextCalled, false)
  assert.equal(result.status, 403)
})

test('requireRole answers 401 when nobody is authenticated', () => {
  const result = run(requireRole('school_admin'), 'GET')
  assert.equal(result.nextCalled, false)
  assert.equal(result.status, 401)
})

test('requireRoleForWrites lets any signed-in role read', () => {
  const middleware = requireRoleForWrites('school_admin', 'registrar')

  for (const method of ['GET', 'HEAD', 'OPTIONS']) {
    const result = run(middleware, method, 'teacher')
    assert.equal(result.nextCalled, true, `${method} should be allowed`)
  }
})

test('requireRoleForWrites blocks writes for other roles', () => {
  const middleware = requireRoleForWrites('school_admin', 'registrar')

  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const result = run(middleware, method, 'teacher')
    assert.equal(result.nextCalled, false, `${method} should be blocked`)
    assert.equal(result.status, 403)
  }
})

test('requireRoleForWrites allows writes for listed roles', () => {
  const middleware = requireRoleForWrites('school_admin', 'registrar')

  for (const role of ['school_admin', 'registrar']) {
    const result = run(middleware, 'DELETE', role)
    assert.equal(result.nextCalled, true, `${role} should be allowed`)
  }
})
