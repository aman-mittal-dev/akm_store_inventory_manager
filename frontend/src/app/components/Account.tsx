import { useCallback, useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import {
  User,
  Mail,
  Calendar,
  CreditCard,
  ArrowLeft,
  Crown,
  AlertTriangle,
  CheckCircle,
  RefreshCw,
  History,
  ExternalLink,
  FileText,
  Receipt,
} from 'lucide-react';
import { formatINR } from '../utils/currency';
import { toast } from 'sonner';
import { AuthAppHeader } from './AuthAppHeader';
import {
  fetchStripeBillingHistory,
  type BillingHistory,
  type BillingInvoiceHistoryItem,
  type BillingSubscriptionHistoryItem,
} from '../services/paymentService';

function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function titleCase(value: string): string {
  if (!value) return '';
  return value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, ' ');
}

export function Account() {
  const navigate = useNavigate();
  const {
    user,
    subscription,
    hasActiveSubscription,
    logout,
    cancelSubscription,
    getDashboardPath,
    refreshUser,
  } = useAuth();

  const [billingHistory, setBillingHistory] = useState<BillingHistory | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const loadBillingHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const data = await fetchStripeBillingHistory();
      setBillingHistory(data);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not load billing history';
      setHistoryError(message);
      setBillingHistory(null);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    void loadBillingHistory();
  }, [user, loadBillingHistory]);

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const handleBackToDashboard = () => {
    if (hasActiveSubscription) {
      navigate(getDashboardPath());
      return;
    }
    toast.message('Subscribe to unlock the dashboard', {
      description: 'Go to Subscription from your profile menu to choose a plan.',
    });
    navigate('/pricing');
  };

  const handleCancelSubscription = async () => {
    if (
      !window.confirm(
        'Are you sure you want to cancel your subscription? Your access will continue until the end of the current billing period.'
      )
    ) {
      return;
    }
    await cancelSubscription();
    if (!subscription?.stripeBacked) {
      toast.success('Subscription cancelled successfully');
    }
    void loadBillingHistory();
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
      case 'paid':
        return 'bg-green-100 text-green-800';
      case 'trial':
      case 'open':
      case 'draft':
        return 'bg-blue-100 text-blue-800';
      case 'expired':
      case 'uncollectible':
      case 'void':
        return 'bg-red-100 text-red-800';
      case 'cancelled':
      case 'canceled':
        return 'bg-gray-100 text-gray-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'active':
      case 'paid':
        return <CheckCircle className="w-5 h-5 text-green-600" />;
      case 'trial':
        return <Crown className="w-5 h-5 text-blue-600" />;
      case 'expired':
      case 'cancelled':
      case 'canceled':
        return <AlertTriangle className="w-5 h-5 text-red-600" />;
      default:
        return null;
    }
  };

  const getPlanName = () => {
    if (!subscription) return 'No Plan';

    switch (subscription.plan) {
      case 'monthly':
        return 'Monthly Plan';
      case 'quarterly':
        return 'Quarterly Plan';
      case 'six_month':
        return '6-Month Plan';
      case 'annual':
        return 'Annual Plan';
      default:
        return 'Unknown Plan';
    }
  };

  const daysRemaining = subscription?.endDate
    ? Math.max(
        0,
        Math.ceil(
          (new Date(subscription.endDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
        )
      )
    : null;

  const subscriptions = billingHistory?.subscriptions ?? [];
  const invoices = billingHistory?.invoices ?? [];
  const hasHistory = subscriptions.length > 0 || invoices.length > 0;

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
      <AuthAppHeader
        leftSlot={
          <Button variant="ghost" size="sm" onClick={handleBackToDashboard} className="mr-1">
            <ArrowLeft className="w-4 h-4 mr-2" />
            {hasActiveSubscription ? 'Back to Dashboard' : 'View Plans'}
          </Button>
        }
      />
      <div className="container mx-auto max-w-4xl py-12 px-4">
        {/* Page Header */}
        <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 mb-2">Account Settings</h1>
            <p className="text-gray-600">Manage your account and subscription</p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              const ok = await refreshUser();
              await loadBillingHistory();
              toast[ok ? 'success' : 'error'](
                ok ? 'Account refreshed.' : 'Could not refresh account.'
              );
            }}
          >
            <RefreshCw className="w-4 h-4 mr-2" />
            Refresh
          </Button>
        </div>

        {/* Account Information */}
        <Card className="p-6 mb-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold text-gray-900">Account Information</h2>
            <Button variant="outline" size="sm" onClick={logout}>
              Log Out
            </Button>
          </div>

          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center">
                <User className="w-6 h-6 text-blue-600" />
              </div>
              <div className="flex-1">
                <p className="text-sm text-gray-600">Name</p>
                <p className="font-medium text-gray-900">{user.name}</p>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-purple-100 rounded-full flex items-center justify-center">
                <Mail className="w-6 h-6 text-purple-600" />
              </div>
              <div className="flex-1">
                <p className="text-sm text-gray-600">Email</p>
                <p className="font-medium text-gray-900">{user.email}</p>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center">
                <Calendar className="w-6 h-6 text-green-600" />
              </div>
              <div className="flex-1">
                <p className="text-sm text-gray-600">Member Since</p>
                <p className="font-medium text-gray-900">
                  {new Date(user.createdAt).toLocaleDateString('en-IN', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })}
                </p>
              </div>
            </div>
          </div>
        </Card>

        {/* Subscription Information */}
        <Card className="p-6 mb-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold text-gray-900">Subscription</h2>
            {subscription && (
              <Badge className={getStatusColor(subscription.status)}>
                <span className="flex items-center gap-1">
                  {getStatusIcon(subscription.status)}
                  {subscription.status.charAt(0).toUpperCase() + subscription.status.slice(1)}
                </span>
              </Badge>
            )}
          </div>

          {subscription ? (
            <div className="space-y-6">
              {/* Current Plan */}
              <div className="bg-gradient-to-br from-blue-50 to-purple-50 rounded-lg p-6 border border-blue-100">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 bg-blue-600 rounded-lg flex items-center justify-center">
                      <Crown className="w-6 h-6 text-white" />
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-gray-900">{getPlanName()}</h3>
                      <p className="text-sm text-gray-600">
                        {formatINR(subscription.amount)} total
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <p className="text-sm text-gray-600 mb-1">Start Date</p>
                    <p className="font-medium text-gray-900">
                      {new Date(subscription.startDate).toLocaleDateString('en-IN', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-600 mb-1">End Date</p>
                    <p className="font-medium text-gray-900">
                      {new Date(subscription.endDate).toLocaleDateString('en-IN', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </p>
                  </div>
                </div>

                {hasActiveSubscription && (
                  <div className="mt-4 pt-4 border-t border-blue-200">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-gray-700">Days Remaining</span>
                      <span className="text-lg font-bold text-blue-600">
                        {daysRemaining === null
                          ? '—'
                          : `${daysRemaining} ${daysRemaining === 1 ? 'day' : 'days'}`}
                      </span>
                    </div>
                    {daysRemaining !== null && (
                      <div className="mt-2 h-2 bg-blue-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-600 rounded-full transition-all"
                          style={{
                            width: `${Math.max(0, Math.min(100, (daysRemaining / 365) * 100))}%`,
                          }}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Cancel scheduled for period end */}
              {subscription.cancelAtPeriodEnd && hasActiveSubscription && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
                  <div className="flex gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="font-medium text-amber-900 mb-1">Cancellation scheduled</p>
                      <p className="text-sm text-amber-800">
                        Your subscription will not renew. You keep full access until{' '}
                        {subscription.endDate
                          ? new Date(subscription.endDate).toLocaleDateString('en-IN', {
                              year: 'numeric',
                              month: 'long',
                              day: 'numeric',
                            })
                          : 'the end of the current billing period'}
                        .
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-col sm:flex-row gap-3">
                {hasActiveSubscription ? (
                  <>
                    <Button
                      onClick={() => navigate('/pricing')}
                      variant="outline"
                      className="flex-1"
                    >
                      <RefreshCw className="w-4 h-4 mr-2" />
                      Upgrade Plan
                    </Button>
                    {subscription.status !== 'cancelled' && !subscription.cancelAtPeriodEnd && (
                      <Button
                        onClick={handleCancelSubscription}
                        variant="outline"
                        className="flex-1 text-red-600 hover:text-red-700 hover:bg-red-50"
                      >
                        Cancel Subscription
                      </Button>
                    )}
                  </>
                ) : (
                  <Button
                    onClick={() => navigate('/pricing')}
                    className="w-full bg-blue-600 hover:bg-blue-700"
                  >
                    <CreditCard className="w-4 h-4 mr-2" />
                    Renew Subscription
                  </Button>
                )}
              </div>

              {/* Warning for Cancelled */}
              {subscription.status === 'cancelled' && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
                  <div className="flex gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="font-medium text-amber-900 mb-1">Subscription Cancelled</p>
                      <p className="text-sm text-amber-800">
                        Your subscription has been cancelled. You can continue using the service until{' '}
                        {new Date(subscription.endDate).toLocaleDateString('en-IN', {
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric',
                        })}
                        .
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Warning for Expired */}
              {subscription.status === 'expired' && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                  <div className="flex gap-3">
                    <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="font-medium text-red-900 mb-1">Subscription Expired</p>
                      <p className="text-sm text-red-800">
                        Your subscription expired on{' '}
                        {new Date(subscription.endDate).toLocaleDateString('en-IN', {
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric',
                        })}
                        . Please renew to continue using the service.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="text-center py-8">
              <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <CreditCard className="w-8 h-8 text-gray-400" />
              </div>
              <h3 className="text-lg font-semibold text-gray-900 mb-2">No Active Subscription</h3>
              <p className="text-gray-600 mb-4">
                Subscribe to unlock all features and start managing your inventory.
              </p>
              <Button
                onClick={() => navigate('/pricing')}
                className="bg-blue-600 hover:bg-blue-700"
              >
                View Pricing Plans
              </Button>
            </div>
          )}
        </Card>

        {/* Billing / subscription transaction history */}
        <Card className="p-6 mb-6">
          <div className="flex items-center justify-between mb-6 gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <History className="w-5 h-5 text-blue-600" />
              <h2 className="text-xl font-bold text-gray-900">Billing History</h2>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadBillingHistory()}
              disabled={historyLoading}
            >
              <RefreshCw className={`w-4 h-4 mr-2 ${historyLoading ? 'animate-spin' : ''}`} />
              {historyLoading ? 'Loading…' : 'Refresh history'}
            </Button>
          </div>

          {historyLoading && !billingHistory ? (
            <p className="text-sm text-gray-500 py-6 text-center">Loading billing history…</p>
          ) : historyError ? (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4">
              <p className="font-medium text-red-900 mb-1">Could not load history</p>
              <p className="text-sm text-red-800 mb-3">{historyError}</p>
              <Button variant="outline" size="sm" onClick={() => void loadBillingHistory()}>
                Try again
              </Button>
            </div>
          ) : !hasHistory ? (
            <div className="text-center py-8">
              <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <Receipt className="w-8 h-8 text-gray-400" />
              </div>
              <h3 className="text-lg font-semibold text-gray-900 mb-2">No billing history yet</h3>
              <p className="text-gray-600">
                Past subscriptions and payments will appear here after you subscribe.
              </p>
            </div>
          ) : (
            <div className="space-y-8">
              {subscriptions.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wide mb-3">
                    Subscriptions
                  </h3>
                  <ul className="divide-y divide-gray-100 border border-gray-100 rounded-lg overflow-hidden">
                    {subscriptions.map((item: BillingSubscriptionHistoryItem) => (
                      <li
                        key={item.id}
                        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 bg-white"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <p className="font-medium text-gray-900">{item.plan_label}</p>
                            <Badge className={getStatusColor(item.status)}>
                              {titleCase(item.status)}
                            </Badge>
                            {item.cancel_at_period_end && item.status === 'active' && (
                              <Badge className="bg-amber-100 text-amber-800">Ends at period end</Badge>
                            )}
                          </div>
                          <p className="text-sm text-gray-600">
                            {formatDate(item.start_at)}
                            {' → '}
                            {formatDate(item.ended_at || item.current_period_end)}
                          </p>
                        </div>
                        <p className="font-semibold text-gray-900 sm:text-right shrink-0">
                          {formatINR(item.amount_inr)}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {invoices.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-gray-700 uppercase tracking-wide mb-3">
                    Payments & invoices
                  </h3>
                  <ul className="divide-y divide-gray-100 border border-gray-100 rounded-lg overflow-hidden">
                    {invoices.map((inv: BillingInvoiceHistoryItem) => (
                      <li
                        key={inv.id}
                        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 bg-white"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <p className="font-medium text-gray-900">
                              {inv.number ? `Invoice ${inv.number}` : 'Invoice'}
                            </p>
                            <Badge className={getStatusColor(inv.status)}>
                              {titleCase(inv.status)}
                            </Badge>
                          </div>
                          <p className="text-sm text-gray-600">
                            {formatDate(inv.created_at)}
                            {inv.description ? ` · ${inv.description}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 sm:justify-end shrink-0">
                          <p className="font-semibold text-gray-900">{formatINR(inv.amount_inr)}</p>
                          {(inv.hosted_invoice_url || inv.invoice_pdf) && (
                            <a
                              href={inv.hosted_invoice_url || inv.invoice_pdf || '#'}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center text-sm text-blue-600 hover:underline"
                            >
                              {inv.hosted_invoice_url ? (
                                <>
                                  <ExternalLink className="w-3.5 h-3.5 mr-1" />
                                  View
                                </>
                              ) : (
                                <>
                                  <FileText className="w-3.5 h-3.5 mr-1" />
                                  PDF
                                </>
                              )}
                            </a>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </Card>

        {/* Help & Support */}
        <Card className="p-6">
          <h2 className="text-xl font-bold text-gray-900 mb-4">Help & Support</h2>
          <div className="space-y-3">
            <p className="text-gray-600">
              Need help? Contact our support team at{' '}
              <a href="mailto:support@inventorymanager.com" className="text-blue-600 hover:underline">
                support@inventorymanager.com
              </a>
            </p>
            <p className="text-sm text-gray-500">
              We typically respond within 24 hours.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
